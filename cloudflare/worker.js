/**
 * Cloudflare Worker + D1 — Short Link Redirect & Auto-Sync API
 *
 * Cara pasang (tanpa terminal / Wrangler):
 * 1. Di Cloudflare Dashboard -> Storage & Databases -> D1 SQL database -> Buat database baru (misal: newscdn-links).
 * 2. Di Cloudflare Dashboard -> Workers & Pages -> Create -> Hello World Worker -> beri nama (misal: newscdn-redirect).
 * 3. Klik "Edit code", ganti seluruh isi worker.js dengan kode ini, lalu klik "Deploy".
 * 4. Buka tab Settings -> Bindings -> Add -> D1 database:
 *    - Variable name: DB  (wajib persis "DB", huruf besar)
 *    - D1 database: pilih database yang baru dibuat
 * 5. (Opsional) Jika Anda juga membuka dashboard dari URL lain selain https://newscdn.github.io
 *    (misal preview AI Studio), tambahkan di Settings -> Variables and Secrets:
 *    - Name: EXTRA_ALLOWED_ORIGINS
 *    - Value: https://url-dashboard-anda.example (pisah koma jika lebih dari satu)
 * 6. Salin URL Worker (misal: https://newscdn-redirect.xxxx.workers.dev) ke menu Pengaturan Domain di dashboard.
 */

const FIREBASE_PROJECT_ID = 'gen-lang-client-0124081074';
const OWNER_EMAIL_SHA256 =
  '45f1e7fd26b045ef99177d109049603b7d4a3b901dd676bbc116cfb2abf81fb5';
const DEFAULT_FALLBACK_URL =
  'https://asiafilm.org/4/8796685a7ba81bc75caa1606d8681caf';
const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_ALLOWED_ORIGINS = ['https://newscdn.github.io'];

let jwkCache = { keys: null, expiresAt: 0 };
let schemaReady = false;

function base64UrlToUint8Array(input) {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart(part) {
  const bytes = base64UrlToUint8Array(part);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getGoogleJwks() {
  const now = Date.now();
  if (jwkCache.keys && now < jwkCache.expiresAt) {
    return jwkCache.keys;
  }
  const res = await fetch(GOOGLE_JWK_URL);
  if (!res.ok) {
    throw new Error('Gagal mengambil kunci publik verifikasi.');
  }
  const data = await res.json();
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(300, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  jwkCache = {
    keys: Array.isArray(data.keys) ? data.keys : [],
    expiresAt: now + ttlMs,
  };
  return jwkCache.keys;
}

async function verifyOwnerToken(request) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Token login tidak ditemukan.' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Format token tidak valid.' };
  }

  let header;
  let payload;
  try {
    header = decodeJwtPart(parts[0]);
    payload = decodeJwtPart(parts[1]);
  } catch {
    return { ok: false, status: 401, error: 'Token tidak dapat dibaca.' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return { ok: false, status: 401, error: 'Algoritma token tidak didukung.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    payload.aud !== FIREBASE_PROJECT_ID ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 60
  ) {
    return { ok: false, status: 401, error: 'Sesi login tidak valid atau kedaluwarsa.' };
  }

  const keys = await getGoogleJwks();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    return { ok: false, status: 401, error: 'Kunci verifikasi token tidak cocok.' };
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlToUint8Array(parts[2]);
  const validSig = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );
  if (!validSig) {
    return { ok: false, status: 401, error: 'Tanda tangan token tidak sah.' };
  }

  if (!payload.email_verified || typeof payload.email !== 'string') {
    return { ok: false, status: 403, error: 'Akun email belum terverifikasi.' };
  }
  const emailHash = await sha256Hex(payload.email.trim().toLowerCase());
  if (emailHash !== OWNER_EMAIL_SHA256) {
    return { ok: false, status: 403, error: 'Akses ditolak. Bukan akun pemilik.' };
  }

  return { ok: true, uid: payload.sub };
}

function getAllowedOrigins(env) {
  const set = new Set(DEFAULT_ALLOWED_ORIGINS);
  const raw = typeof env.EXTRA_ALLOWED_ORIGINS === 'string' ? env.EXTRA_ALLOWED_ORIGINS : '';
  for (const item of raw.split(',')) {
    const trimmed = item.trim().replace(/\/+$/, '');
    if (/^https?:\/\/[^/\s]+$/i.test(trimmed)) {
      set.add(trimmed.toLowerCase());
    }
  }
  return set;
}

function buildAuthCorsHeaders(request, env) {
  const origin = (request.headers.get('Origin') || '').trim().toLowerCase().replace(/\/+$/, '');
  const allowed = getAllowedOrigins(env);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && allowed.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data, status, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function normalizeHost(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
  if (!cleaned || cleaned.length > 120 || !/^[a-z0-9.-]+$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function normalizeSlug(raw) {
  let value = String(raw || '');
  try {
    value = decodeURIComponent(value);
  } catch {
    // Biarkan nilai asli jika bukan URI valid
  }
  return value.trim().toLowerCase().replace(/^\/+|\/+$/g, '').slice(0, 300);
}

function validateHttpUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 2048) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

async function ensureSchema(db) {
  if (schemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS links (
        id TEXT PRIMARY KEY,
        domain TEXT NOT NULL,
        slug TEXT NOT NULL,
        target_url TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        delay_seconds INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_links_domain_slug ON links(domain, slug)`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`
    )
    .run();
  schemaReady = true;
}

async function getFallbackUrl(db) {
  const row = await db
    .prepare(`SELECT value FROM config WHERE key = ?`)
    .bind('fallback_url')
    .first();
  return validateHttpUrl(row?.value) || DEFAULT_FALLBACK_URL;
}

function sanitizeIncomingLink(item) {
  if (!item || typeof item !== 'object') return null;
  const domain = normalizeHost(item.domain);
  const slug = normalizeSlug(item.slug);
  const targetUrl = validateHttpUrl(item.targetUrl || item.url);
  if (!domain || !slug || !targetUrl) return null;

  const rawId = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const id = rawId || `lnk-${domain}-${slug}`.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  const title = String(item.title || slug).trim().slice(0, 200);
  const delaySeconds = Math.max(0, Math.min(10, Math.round(Number(item.delaySeconds ?? item.delay) || 0)));
  const active = item.active === false ? 0 : 1;
  const updatedAt = new Date().toISOString();

  return { id, domain, slug, targetUrl, title, delaySeconds, active, updatedAt };
}

function buildUpsertStatement(db, clean) {
  return db
    .prepare(
      `INSERT INTO links (id, domain, slug, target_url, title, delay_seconds, active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(domain, slug) DO UPDATE SET
         id = excluded.id,
         target_url = excluded.target_url,
         title = excluded.title,
         delay_seconds = excluded.delay_seconds,
         active = excluded.active,
         updated_at = excluded.updated_at`
    )
    .bind(
      clean.id,
      clean.domain,
      clean.slug,
      clean.targetUrl,
      clean.title,
      clean.delaySeconds,
      clean.active,
      clean.updatedAt
    );
}

async function runBatchChunked(db, statements) {
  const CHUNK_SIZE = 50;
  for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
    await db.batch(statements.slice(i, i + CHUNK_SIZE));
  }
}

export default {
  async fetch(request, env) {
    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: 'Binding D1 "DB" belum dipasang di Worker.' },
        500,
        { 'Access-Control-Allow-Origin': '*' }
      );
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const publicCors = { 'Access-Control-Allow-Origin': '*' };

    // 1. Health check publik
    if (path === '/health' && request.method === 'GET') {
      await ensureSchema(env.DB);
      return jsonResponse({ ok: true, service: 'newscdn-d1-redirect' }, 200, publicCors);
    }

    // 2. Endpoint lookup publik (dipanggil oleh 404.html di semua domain github.io)
    if (path === '/r' && request.method === 'GET') {
      await ensureSchema(env.DB);
      const domain = normalizeHost(url.searchParams.get('d'));
      const slug = normalizeSlug(url.searchParams.get('s'));
      const fallbackUrl = await getFallbackUrl(env.DB);

      if (!domain || !slug) {
        return jsonResponse({ found: false, fallbackUrl }, 200, publicCors);
      }

      const row = await env.DB
        .prepare(
          `SELECT target_url, title, delay_seconds, active
           FROM links
           WHERE domain = ? AND slug = ?
           LIMIT 1`
        )
        .bind(domain, slug)
        .first();

      if (!row || !row.active || !validateHttpUrl(row.target_url)) {
        return jsonResponse({ found: false, fallbackUrl }, 200, publicCors);
      }

      return jsonResponse(
        {
          found: true,
          url: row.target_url,
          title: row.title || slug,
          delay: Number(row.delay_seconds) || 0,
          fallbackUrl,
        },
        200,
        publicCors
      );
    }

    // 3. Endpoint redirect langsung HTTP 302: /go/<domain>/<slug>
    if (path.startsWith('/go/') && request.method === 'GET') {
      await ensureSchema(env.DB);
      const rest = path.slice(4);
      const slashIdx = rest.indexOf('/');
      const fallbackUrl = await getFallbackUrl(env.DB);
      if (slashIdx <= 0) {
        return Response.redirect(fallbackUrl, 302);
      }
      const domain = normalizeHost(rest.slice(0, slashIdx));
      const slug = normalizeSlug(rest.slice(slashIdx + 1));
      if (!domain || !slug) {
        return Response.redirect(fallbackUrl, 302);
      }

      const row = await env.DB
        .prepare(
          `SELECT target_url, active
           FROM links
           WHERE domain = ? AND slug = ?
           LIMIT 1`
        )
        .bind(domain, slug)
        .first();

      const target = row && row.active ? validateHttpUrl(row.target_url) : '';
      return Response.redirect(target || fallbackUrl, 302);
    }

    // 4. Preflight CORS & Auth untuk endpoint dashboard (/api/*)
    if (path.startsWith('/api/')) {
      const authCors = buildAuthCorsHeaders(request, env);

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: authCors });
      }

      const authCheck = await verifyOwnerToken(request);
      if (!authCheck.ok) {
        return jsonResponse({ ok: false, error: authCheck.error }, authCheck.status, authCors);
      }

      await ensureSchema(env.DB);

      // Statistik jumlah link di D1
      if (path === '/api/stats' && request.method === 'GET') {
        const totals = await env.DB
          .prepare(
            `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active
             FROM links`
          )
          .first();
        const fallbackUrl = await getFallbackUrl(env.DB);
        return jsonResponse(
          {
            ok: true,
            total: Number(totals?.total) || 0,
            active: Number(totals?.active) || 0,
            fallbackUrl,
          },
          200,
          authCors
        );
      }

      // Ambil daftar semua link dari D1 (untuk pemulihan / sinkronisasi)
      if (path === '/api/links' && request.method === 'GET') {
        const { results } = await env.DB
          .prepare(
            `SELECT id, domain, slug, target_url, title, delay_seconds, active, updated_at
             FROM links
             ORDER BY updated_at DESC
             LIMIT 5000`
          )
          .all();
        const fallbackUrl = await getFallbackUrl(env.DB);
        return jsonResponse({ ok: true, links: results || [], fallbackUrl }, 200, authCors);
      }

      // Tambah / edit satu link
      if (path === '/api/links' && request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ ok: false, error: 'Payload JSON tidak valid.' }, 400, authCors);
        }

        const clean = sanitizeIncomingLink(body);
        if (!clean) {
          return jsonResponse(
            { ok: false, error: 'Data domain, slug, atau URL tujuan tidak valid.' },
            400,
            authCors
          );
        }

        const statements = [];
        const oldDomain = normalizeHost(body.oldDomain);
        const oldSlug = normalizeSlug(body.oldSlug);
        if (oldDomain && oldSlug && (oldDomain !== clean.domain || oldSlug !== clean.slug)) {
          statements.push(
            env.DB
              .prepare(`DELETE FROM links WHERE domain = ? AND slug = ?`)
              .bind(oldDomain, oldSlug)
          );
        }
        statements.push(
          env.DB.prepare(`DELETE FROM links WHERE id = ? AND (domain != ? OR slug != ?)`).bind(
            clean.id,
            clean.domain,
            clean.slug
          )
        );
        statements.push(buildUpsertStatement(env.DB, clean));
        await runBatchChunked(env.DB, statements);

        return jsonResponse({ ok: true, id: clean.id }, 200, authCors);
      }

      // Tambah / edit batch link (100+ sekaligus dalam < 1 detik)
      if (path === '/api/links/batch' && request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ ok: false, error: 'Payload JSON tidak valid.' }, 400, authCors);
        }

        const rawItems = Array.isArray(body?.links) ? body.links : [];
        if (rawItems.length === 0) {
          return jsonResponse({ ok: false, error: 'Daftar links kosong.' }, 400, authCors);
        }

        const statements = [];
        let validCount = 0;
        for (const item of rawItems.slice(0, 5000)) {
          const clean = sanitizeIncomingLink(item);
          if (!clean) continue;
          statements.push(buildUpsertStatement(env.DB, clean));
          validCount += 1;
        }
        if (statements.length === 0) {
          return jsonResponse({ ok: false, error: 'Tidak ada link valid untuk disimpan.' }, 400, authCors);
        }
        await runBatchChunked(env.DB, statements);
        return jsonResponse({ ok: true, saved: validCount }, 200, authCors);
      }

      // Hapus link
      if (path === '/api/links/delete' && request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ ok: false, error: 'Payload JSON tidak valid.' }, 400, authCors);
        }

        const domain = normalizeHost(body.domain);
        const slug = normalizeSlug(body.slug);
        const id = String(body.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);

        if (domain && slug) {
          await env.DB
            .prepare(`DELETE FROM links WHERE domain = ? AND slug = ?`)
            .bind(domain, slug)
            .run();
        } else if (id) {
          await env.DB.prepare(`DELETE FROM links WHERE id = ?`).bind(id).run();
        } else {
          return jsonResponse({ ok: false, error: 'Parameter hapus tidak lengkap.' }, 400, authCors);
        }

        return jsonResponse({ ok: true }, 200, authCors);
      }

      // Simpan pengaturan fallback URL
      if (path === '/api/config' && request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ ok: false, error: 'Payload JSON tidak valid.' }, 400, authCors);
        }

        const fallbackUrl = validateHttpUrl(body.fallbackUrl) || DEFAULT_FALLBACK_URL;
        await env.DB
          .prepare(
            `INSERT INTO config (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
          )
          .bind('fallback_url', fallbackUrl, new Date().toISOString())
          .run();

        return jsonResponse({ ok: true, fallbackUrl }, 200, authCors);
      }

      // Sinkronisasi penuh seluruh link + fallback URL
      if (path === '/api/sync' && request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ ok: false, error: 'Payload JSON tidak valid.' }, 400, authCors);
        }

        const statements = [];
        const fallbackUrl = validateHttpUrl(body.fallbackUrl) || DEFAULT_FALLBACK_URL;
        statements.push(
          env.DB
            .prepare(
              `INSERT INTO config (key, value, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
            )
            .bind('fallback_url', fallbackUrl, new Date().toISOString())
        );

        const rawItems = Array.isArray(body.links) ? body.links : [];
        let saved = 0;
        for (const item of rawItems.slice(0, 5000)) {
          const clean = sanitizeIncomingLink(item);
          if (!clean) continue;
          statements.push(buildUpsertStatement(env.DB, clean));
          saved += 1;
        }

        await runBatchChunked(env.DB, statements);
        return jsonResponse({ ok: true, saved, fallbackUrl }, 200, authCors);
      }

      return jsonResponse({ ok: false, error: 'Endpoint tidak ditemukan.' }, 404, authCors);
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404, publicCors);
  },
};
