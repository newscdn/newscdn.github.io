import { User } from 'firebase/auth';
import { DEFAULT_FALLBACK_REDIRECT_URL } from '../data/defaultData';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';
import { getFullSlugPath, getLinkDomain, sanitizeDomain } from './urlHelpers';

export interface WorkerStatsResult {
  ok: boolean;
  total?: number;
  active?: number;
  fallbackUrl?: string;
  error?: string;
}

export interface WorkerSyncResult {
  ok: boolean;
  saved?: number;
  error?: string;
}

export function normalizeWorkerUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function extractDomainHost(domainUrl: string): string {
  return sanitizeDomain(domainUrl)
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

function toD1LinkPayload(item: ShortLinkItem, settings: DomainSettings) {
  return {
    id: item.id,
    domain: extractDomainHost(getLinkDomain(item, settings)),
    slug: getFullSlugPath(settings, item.slug).toLowerCase(),
    targetUrl: item.targetUrl,
    title: item.title || item.slug,
    delaySeconds: Math.max(0, Math.min(10, Number(item.delaySeconds) || 0)),
    active: Boolean(item.active),
  };
}

async function authedWorkerFetch<T>(
  workerUrl: string,
  user: User,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) {
    throw new Error('URL Cloudflare Worker belum valid.');
  }
  const token = await user.getIdToken();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' && data.error
        ? data.error
        : `HTTP ${res.status}`
    );
  }
  return data as T;
}

export async function testWorkerConnection(
  workerUrl: string,
  user?: User | null
): Promise<WorkerStatsResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) {
    return { ok: false, error: 'Masukkan URL Worker HTTPS yang valid (contoh: https://nama.akun.workers.dev).' };
  }

  try {
    const healthRes = await fetch(`${base}/health`, { cache: 'no-store' });
    const healthJson = await healthRes.json().catch(() => ({}));
    if (!healthRes.ok || !healthJson?.ok) {
      return {
        ok: false,
        error:
          typeof healthJson?.error === 'string'
            ? healthJson.error
            : `Endpoint /health merespons HTTP ${healthRes.status}. Pastikan binding D1 bernama DB sudah terpasang.`,
      };
    }
  } catch {
    return {
      ok: false,
      error: 'Gagal menghubungi Worker. Periksa kembali URL Worker dan pastikan sudah di-Deploy.',
    };
  }

  if (!user) {
    return { ok: true };
  }

  try {
    const stats = await authedWorkerFetch<WorkerStatsResult>(base, user, '/api/stats', {
      method: 'GET',
    });
    return {
      ok: true,
      total: Number(stats.total) || 0,
      active: Number(stats.active) || 0,
      fallbackUrl: stats.fallbackUrl,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Worker aktif, tapi gagal akses API pemilik (${msg}). Jika membuka dashboard selain dari https://newscdn.github.io, tambahkan origin ini ke EXTRA_ALLOWED_ORIGINS di Cloudflare Worker.`,
    };
  }
}

export async function syncSingleLinkToD1(
  workerUrl: string,
  user: User,
  item: ShortLinkItem,
  settings: DomainSettings,
  previous?: { domainUrl: string; slug: string }
): Promise<WorkerSyncResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) return { ok: false };
  try {
    const payload: Record<string, unknown> = toD1LinkPayload(item, settings);
    if (previous) {
      payload.oldDomain = extractDomainHost(previous.domainUrl);
      payload.oldSlug = getFullSlugPath(settings, previous.slug).toLowerCase();
    }
    await authedWorkerFetch(base, user, '/api/links', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return { ok: true, saved: 1 };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function syncBatchLinksToD1(
  workerUrl: string,
  user: User,
  items: ShortLinkItem[],
  settings: DomainSettings
): Promise<WorkerSyncResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base || items.length === 0) return { ok: false };
  try {
    const data = await authedWorkerFetch<{ ok: boolean; saved?: number }>(
      base,
      user,
      '/api/links/batch',
      {
        method: 'POST',
        body: JSON.stringify({
          links: items.map((item) => toD1LinkPayload(item, settings)),
        }),
      }
    );
    return { ok: true, saved: Number(data.saved) || items.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function deleteLinkFromD1(
  workerUrl: string,
  user: User,
  item: ShortLinkItem,
  settings: DomainSettings
): Promise<WorkerSyncResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) return { ok: false };
  try {
    await authedWorkerFetch(base, user, '/api/links/delete', {
      method: 'POST',
      body: JSON.stringify({
        id: item.id,
        domain: extractDomainHost(getLinkDomain(item, settings)),
        slug: getFullSlugPath(settings, item.slug).toLowerCase(),
      }),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function syncConfigToD1(
  workerUrl: string,
  user: User,
  settings: DomainSettings
): Promise<WorkerSyncResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) return { ok: false };
  try {
    await authedWorkerFetch(base, user, '/api/config', {
      method: 'POST',
      body: JSON.stringify({
        fallbackUrl: settings.rootFallbackUrl.trim() || DEFAULT_FALLBACK_REDIRECT_URL,
      }),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function syncAllLinksToD1(
  workerUrl: string,
  user: User,
  links: ShortLinkItem[],
  settings: DomainSettings
): Promise<WorkerSyncResult> {
  const base = normalizeWorkerUrl(workerUrl);
  if (!base) return { ok: false, error: 'URL Worker belum valid.' };
  try {
    const data = await authedWorkerFetch<{ ok: boolean; saved?: number }>(
      base,
      user,
      '/api/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          fallbackUrl: settings.rootFallbackUrl.trim() || DEFAULT_FALLBACK_REDIRECT_URL,
          links: links.map((item) => toD1LinkPayload(item, settings)),
        }),
      }
    );
    return { ok: true, saved: Number(data.saved) || 0 };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
