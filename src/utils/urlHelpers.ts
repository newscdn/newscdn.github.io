import { DomainSettings, PlatformType, RedirectMode } from '../types/shortlink';

export function detectPlatform(url: string): PlatformType {
  const lower = url.toLowerCase();
  if (
    lower.includes('shopee.co.id') ||
    lower.includes('s.shopee.') ||
    lower.includes('shp.ee') ||
    lower.includes('shopee.com')
  ) {
    return 'shopee';
  }
  if (lower.includes('tokopedia.com') || lower.includes('tokopedia.link') || lower.includes('tkp.me')) {
    return 'tokopedia';
  }
  if (lower.includes('tiktok.com') || lower.includes('vt.tiktok.com')) {
    return 'tiktok';
  }
  if (lower.includes('lazada.co.id') || lower.includes('lazada.com') || lower.includes('c.lazada.')) {
    return 'lazada';
  }
  if (lower.includes('blibli.com') || lower.includes('blib.li')) {
    return 'blibli';
  }
  return 'custom';
}

export function platformLabel(platform: PlatformType): string {
  switch (platform) {
    case 'shopee':
      return 'Shopee Affiliate';
    case 'tokopedia':
      return 'Tokopedia';
    case 'tiktok':
      return 'TikTok Shop';
    case 'lazada':
      return 'Lazada';
    case 'blibli':
      return 'Blibli';
    default:
      return 'Website / URL Umum';
  }
}

export function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_/.]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/\/+/g, '/')
    .replace(/^[/.\-]+|[/.\-]+$/g, '');
}

export function normalizeSlugSuffix(suffix: string): string {
  const cleaned = suffix
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9.]/g, '')
    .replace(/^\.+/, '');
  if (!cleaned) return '';
  return `.${cleaned}`;
}

export function applySlugSuffix(baseSlug: string, suffix: string): string {
  const cleanBase = sanitizeSlug(baseSlug);
  const cleanSuffix = normalizeSlugSuffix(suffix);
  if (!cleanBase) return '';
  if (!cleanSuffix) return cleanBase;
  if (cleanBase.endsWith(cleanSuffix)) return cleanBase;
  const withoutExistingExt = cleanBase.replace(/\.[a-z0-9]{1,8}$/i, '');
  return `${withoutExistingExt || cleanBase}${cleanSuffix}`;
}

export function splitSlugAndSuffix(
  fullSlug: string,
  presetSuffixes: string[]
): { base: string; suffixPreset: string; customSuffix: string } {
  const clean = sanitizeSlug(fullSlug);
  const match = clean.match(/(\.[a-z0-9]{1,8})$/i);
  if (!match) {
    return { base: clean, suffixPreset: '', customSuffix: '' };
  }
  const ext = match[1].toLowerCase();
  const base = clean.slice(0, -ext.length);
  if (presetSuffixes.includes(ext)) {
    return { base, suffixPreset: ext, customSuffix: '' };
  }
  return { base, suffixPreset: 'custom', customSuffix: ext };
}

export function sanitizeDomain(input: string): string {
  let clean = input.trim().replace(/\/+$/, '');
  if (!clean) return 'https://newscdn.github.io';
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  return clean;
}

export function generateRandomSlug(length = 6): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function extractSlugFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);

    if (segments.length === 0) {
      const hostBase = parsed.hostname.replace(/^www\./, '').split('.')[0] || 'link';
      return sanitizeSlug(hostBase) || generateRandomSlug(6);
    }

    let last = decodeURIComponent(segments[segments.length - 1]);
    // Hilangkan ekstensi file umum (.html, .php)
    last = last.replace(/\.(html?|php|aspx?)$/i, '');
    // Untuk URL produk Shopee panjang (...-i.123456.7890123), ambil nama produknya
    last = last.replace(/-i\.\d+\.\d+$/i, '');

    let cleaned = sanitizeSlug(last);
    if (!cleaned && segments.length > 1) {
      cleaned = sanitizeSlug(segments[segments.length - 2]);
    }
    if (!cleaned) {
      cleaned = generateRandomSlug(6);
    }
    if (cleaned.length > 42) {
      cleaned = cleaned.slice(0, 42).replace(/-+$/, '');
    }
    return cleaned || generateRandomSlug(6);
  } catch {
    return generateRandomSlug(6);
  }
}

export function ensureUniqueSlug(
  candidate: string,
  usedSlugs: Set<string>,
  suffix = ''
): string {
  const cleanSuffix = normalizeSlugSuffix(suffix);
  const rawBase = sanitizeSlug(candidate) || generateRandomSlug(6);
  const strippedBase = cleanSuffix
    ? rawBase.replace(/\.[a-z0-9]{1,8}$/i, '') || rawBase
    : rawBase;

  const firstAttempt = cleanSuffix ? `${strippedBase}${cleanSuffix}` : strippedBase;
  if (!usedSlugs.has(firstAttempt)) {
    usedSlugs.add(firstAttempt);
    return firstAttempt;
  }

  let counter = 2;
  while (
    usedSlugs.has(
      cleanSuffix ? `${strippedBase}-${counter}${cleanSuffix}` : `${strippedBase}-${counter}`
    )
  ) {
    counter += 1;
  }
  const unique = cleanSuffix
    ? `${strippedBase}-${counter}${cleanSuffix}`
    : `${strippedBase}-${counter}`;
  usedSlugs.add(unique);
  return unique;
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildFinalTargetUrl(
  baseUrl: string,
  tracking: {
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    shopeeSubId?: string;
  }
): string {
  const trimmed = baseUrl.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (tracking.utmSource?.trim()) {
      url.searchParams.set('utm_source', tracking.utmSource.trim());
    }
    if (tracking.utmMedium?.trim()) {
      url.searchParams.set('utm_medium', tracking.utmMedium.trim());
    }
    if (tracking.utmCampaign?.trim()) {
      url.searchParams.set('utm_campaign', tracking.utmCampaign.trim());
    }
    if (tracking.shopeeSubId?.trim()) {
      url.searchParams.set('sub_id', tracking.shopeeSubId.trim());
    }
    return url.toString();
  } catch {
    return trimmed;
  }
}

export function normalizeDomainList(
  domains: string[] | undefined,
  baseDomain: string
): string[] {
  const cleanBase = sanitizeDomain(baseDomain);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const d of [cleanBase, ...(domains || [])]) {
    const cleaned = sanitizeDomain(d);
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result.slice(0, 25);
}

export function getLinkDomain(
  link: { linkDomain?: string } | null | undefined,
  settings: DomainSettings
): string {
  return sanitizeDomain(link?.linkDomain || settings.baseDomain);
}

export function getFullSlugPath(settings: DomainSettings, slug: string): string {
  const cleanSlug = sanitizeSlug(slug);
  const cleanPrefix = sanitizeSlug(settings.pathPrefix);
  if (!cleanPrefix) return cleanSlug;
  return `${cleanPrefix}/${cleanSlug}`;
}

export function buildShortUrl(
  settings: DomainSettings,
  slug: string,
  modeOverride?: RedirectMode,
  domainOverride?: string
): string {
  const domain = sanitizeDomain(domainOverride || settings.baseDomain);
  const mode = modeOverride ?? settings.preferredMode;
  const fullPath = getFullSlugPath(settings, slug);
  if (!fullPath) return domain;

  if (mode === 'query-param') {
    return `${domain}/?go=${encodeURIComponent(fullPath)}`;
  }
  return `${domain}/${fullPath}`;
}

export function formatIndonesianDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}
