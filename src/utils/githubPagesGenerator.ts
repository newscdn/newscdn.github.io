import JSZip from 'jszip';
import { DEFAULT_FALLBACK_REDIRECT_URL } from '../data/defaultData';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';
import {
  buildShortUrl,
  getFullSlugPath,
  getLinkDomain,
  sanitizeDomain,
  sanitizeSlug,
} from './urlHelpers';

const PRIMARY_HUB_HOST = 'newscdn.github.io';
const CENTRAL_LINKS_URL = 'https://newscdn.github.io/links.json';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function extractHost(domainUrl: string): string {
  return sanitizeDomain(domainUrl)
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
}

export interface ExportedLinkEntry {
  url: string;
  title: string;
  description: string;
  platform: string;
  delay: number;
  active: boolean;
}

export interface ExportedLinksPayload {
  version: number;
  domain: string;
  brandName: string;
  pathPrefix: string;
  fallbackUrl: string;
  generatedAt: string;
  totalActive: number;
  byDomain: Record<string, Record<string, ExportedLinkEntry>>;
  links: Record<string, ExportedLinkEntry>;
}

export function buildLinksPayload(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { combineAllDomains?: boolean }
): ExportedLinksPayload {
  const combineAll = Boolean(options?.combineAllDomains);
  const domain = sanitizeDomain(settings.baseDomain);
  const targetHost = extractHost(domain);
  const fallbackUrl =
    settings.rootFallbackUrl.trim() && /^https?:\/\//i.test(settings.rootFallbackUrl.trim())
      ? settings.rootFallbackUrl.trim()
      : DEFAULT_FALLBACK_REDIRECT_URL;

  const byDomain: Record<string, Record<string, ExportedLinkEntry>> = {};
  const primaryFlatMap: Record<string, ExportedLinkEntry> = {};
  let totalActive = 0;

  for (const item of links) {
    if (!item.active) continue;
    const key = getFullSlugPath(settings, item.slug).toLowerCase();
    if (!key) continue;

    const itemHost = extractHost(getLinkDomain(item, settings));
    if (!combineAll && itemHost !== targetHost) {
      continue;
    }

    const entry: ExportedLinkEntry = {
      url: item.targetUrl,
      title: item.title || item.slug,
      description: item.description || '',
      platform: item.platform,
      delay: item.delaySeconds,
      active: item.active,
    };

    if (!byDomain[itemHost]) {
      byDomain[itemHost] = {};
    }
    byDomain[itemHost][key] = entry;
    totalActive += 1;

    if (!combineAll || itemHost === targetHost) {
      primaryFlatMap[key] = entry;
    }
  }

  return {
    version: 2,
    domain,
    brandName: settings.brandName || 'NewsCDN',
    pathPrefix: sanitizeSlug(settings.pathPrefix),
    fallbackUrl,
    generatedAt: new Date().toISOString(),
    totalActive,
    byDomain,
    links: primaryFlatMap,
  };
}

export function generateLinksJson(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { combineAllDomains?: boolean }
): string {
  return JSON.stringify(buildLinksPayload(links, settings, options), null, 2);
}

export function generateStaticSlugHtml(link: ShortLinkItem, settings: DomainSettings): string {
  const shortUrl = buildShortUrl(settings, link.slug, 'folder-200', link.linkDomain);
  const title = escapeHtml(link.title || `Mengalihkan ke ${link.slug}`);
  const description = escapeHtml(
    link.description || `Tautan resmi dari ${settings.brandName || 'NewsCDN'}`
  );
  const targetHtml = escapeHtml(link.targetUrl);
  const targetJson = safeJsonForInlineScript(link.targetUrl);
  const delay = Math.max(0, Math.min(10, Number(link.delaySeconds) || 0));

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="noindex, nofollow" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${escapeHtml(shortUrl)}" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <link rel="canonical" href="${targetHtml}" />
    <meta http-equiv="refresh" content="${delay};url=${targetHtml}" />
    <style>
      :root { color-scheme: light; }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #f8fafc;
        color: #0f172a;
      }
      .card {
        width: 100%;
        max-width: 440px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 28px;
        box-sizing: border-box;
      }
      .brand { font-size: 13px; font-weight: 600; color: #64748b; margin-bottom: 12px; }
      h1 { font-size: 18px; line-height: 1.4; margin: 0 0 8px; }
      p { font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 20px; }
      .btn {
        display: inline-block;
        padding: 10px 16px;
        background: #ea580c;
        color: #ffffff;
        text-decoration: none;
        border-radius: 8px;
        font-size: 14px;
        font-weight: 600;
      }
      .btn:hover { background: #c2410c; }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="brand">${escapeHtml(settings.brandName || 'NewsCDN')}</div>
      <h1>${title}</h1>
      <p>Anda sedang dialihkan secara otomatis ke halaman tujuan${delay > 0 ? ` dalam ${delay} detik` : ''}.</p>
      <a class="btn" href="${targetHtml}" rel="noopener noreferrer">Lanjutkan Sekarang</a>
    </main>
    <script>
      (function () {
        var target = ${targetJson};
        var delayMs = ${delay * 1000};
        if (!target) return;
        if (delayMs <= 0) {
          window.location.replace(target);
        } else {
          setTimeout(function () {
            window.location.replace(target);
          }, delayMs);
        }
      })();
    </script>
  </body>
</html>
`;
}

export function generate404Html(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { templateOnly?: boolean; workerUrl?: string }
): string {
  const templateOnly = Boolean(options?.templateOnly);
  const cleanWorkerUrl = String(options?.workerUrl || '').trim().replace(/\/+$/, '');
  const payload = templateOnly ? { links: {} } : buildLinksPayload(links, settings);
  const compactMap: Record<string, { url: string; title: string; delay: number }> = {};
  for (const [slug, data] of Object.entries(payload.links)) {
    compactMap[slug.toLowerCase()] = {
      url: data.url,
      title: data.title,
      delay: data.delay,
    };
  }
  const inlineMapJson = safeJsonForInlineScript(compactMap);
  const fallbackJson = safeJsonForInlineScript(
    settings.rootFallbackUrl.trim() || DEFAULT_FALLBACK_REDIRECT_URL
  );
  const domainHost = extractHost(settings.baseDomain);
  const configuredHostJson = safeJsonForInlineScript(domainHost);
  const hubHostJson = safeJsonForInlineScript(PRIMARY_HUB_HOST);
  const centralUrlJson = safeJsonForInlineScript(CENTRAL_LINKS_URL);
  const workerUrlJson = safeJsonForInlineScript(cleanWorkerUrl);
  const brandName = escapeHtml(settings.brandName || 'NewsCDN');

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Mengalihkan... — ${brandName}</title>
    <meta name="robots" content="noindex, nofollow" />
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #f8fafc;
        color: #0f172a;
      }
      .box {
        width: 100%;
        max-width: 440px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 28px;
        box-sizing: border-box;
      }
      .brand { font-size: 13px; font-weight: 600; color: #64748b; margin-bottom: 10px; }
      h1 { font-size: 18px; margin: 0 0 8px; }
      p { font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 18px; }
      .btn {
        display: inline-block;
        padding: 10px 16px;
        background: #0f172a;
        color: #ffffff;
        text-decoration: none;
        border-radius: 8px;
        font-size: 14px;
        font-weight: 600;
      }
    </style>
  </head>
  <body>
    <main class="box" id="status-box">
      <div class="brand" id="brand-host">${escapeHtml(domainHost)}</div>
      <h1 id="heading">Memeriksa tautan tujuan...</h1>
      <p id="message">Mohon tunggu sebentar, Anda sedang diarahkan ke halaman tujuan.</p>
      <a class="btn" id="action-link" href="/" style="display:none;">Buka Halaman Tujuan</a>
    </main>
    <script>
      (function () {
        var CLOUDFLARE_WORKER_URL = ${workerUrlJson};
        var PRIMARY_HUB_HOST = ${hubHostJson};
        var CENTRAL_LINKS_URL = ${centralUrlJson};
        var CONFIGURED_HOST = ${configuredHostJson};
        var INLINE_LINKS = ${inlineMapJson};
        var DEFAULT_FALLBACK_URL = ${fallbackJson};
        var TEMPLATE_ONLY = ${templateOnly ? 'true' : 'false'};

        function normalizeSlug(raw) {
          try {
            return decodeURIComponent(String(raw || ''))
              .toLowerCase()
              .replace(/^\\/+|\\/+$/g, '');
          } catch (e) {
            return String(raw || '').toLowerCase().replace(/^\\/+|\\/+$/g, '');
          }
        }

        function normalizeHost(raw) {
          return String(raw || '')
            .trim()
            .toLowerCase()
            .replace(/^https?:\\/\\//i, '')
            .replace(/\\/.*$/, '');
        }

        function isSafeHttpUrl(url) {
          return typeof url === 'string' && /^https?:\\/\\//i.test(url.trim());
        }

        function performRedirect(entry) {
          if (!entry || !isSafeHttpUrl(entry.url)) return false;
          var btn = document.getElementById('action-link');
          var heading = document.getElementById('heading');
          var message = document.getElementById('message');
          if (heading) heading.textContent = entry.title || 'Mengalihkan ke halaman tujuan';
          if (btn) {
            btn.href = entry.url;
            btn.style.display = 'inline-block';
          }
          var delayMs = Math.max(0, Number(entry.delay) || 0) * 1000;
          if (delayMs <= 0) {
            window.location.replace(entry.url);
          } else {
            if (message) {
              message.textContent = 'Anda akan dialihkan dalam ' + Math.round(delayMs / 1000) + ' detik.';
            }
            setTimeout(function () {
              window.location.replace(entry.url);
            }, delayMs);
          }
          return true;
        }

        function redirectToFallback(configuredFallback) {
          var target = isSafeHttpUrl(configuredFallback)
            ? configuredFallback.trim()
            : DEFAULT_FALLBACK_URL;
          if (isSafeHttpUrl(target)) {
            window.location.replace(target);
          }
        }

        function findEntryInMap(map, slug) {
          if (!map || typeof map !== 'object') return null;
          if (map[slug]) return map[slug];
          var keys = Object.keys(map);
          for (var i = 0; i < keys.length; i++) {
            if (normalizeSlug(keys[i]) === slug) {
              return map[keys[i]];
            }
          }
          return null;
        }

        function findDomainMap(byDomain, host) {
          if (!byDomain || typeof byDomain !== 'object') return null;
          if (byDomain[host]) return byDomain[host];
          var hosts = Object.keys(byDomain);
          for (var i = 0; i < hosts.length; i++) {
            if (normalizeHost(hosts[i]) === host) {
              return byDomain[hosts[i]];
            }
          }
          return null;
        }

        function fetchJson(url) {
          return fetch(url, { cache: 'no-store' })
            .then(function (res) {
              if (!res.ok) return null;
              return res.json();
            })
            .catch(function () {
              return null;
            });
        }

        function resolveFromData(data, currentHost, pathSlug) {
          if (!data || typeof data !== 'object') return false;
          var fallbackUrl = data.fallbackUrl || DEFAULT_FALLBACK_URL;
          var matched = null;

          if (data.byDomain && typeof data.byDomain === 'object') {
            var domainMap = findDomainMap(data.byDomain, currentHost);
            if (domainMap) {
              matched = findEntryInMap(domainMap, pathSlug);
            }
          }

          if (!matched && data.links && typeof data.links === 'object') {
            var dataHost = normalizeHost(data.domain);
            if (!data.byDomain || !dataHost || dataHost === currentHost) {
              matched = findEntryInMap(data.links, pathSlug);
            }
          }

          if (matched && matched.active !== false && performRedirect(matched)) {
            return true;
          }
          return false;
        }

        var pathSlug = normalizeSlug(window.location.pathname);
        if (!pathSlug) {
          window.location.replace('/');
          return;
        }

        var currentHost = normalizeHost(window.location.hostname) || CONFIGURED_HOST || PRIMARY_HUB_HOST;
        var brandEl = document.getElementById('brand-host');
        if (brandEl && currentHost) {
          brandEl.textContent = currentHost;
        }

        function runStaticFallback() {
          var primaryUrl = currentHost === PRIMARY_HUB_HOST ? '/links.json' : CENTRAL_LINKS_URL;
          var secondaryUrl = currentHost === PRIMARY_HUB_HOST ? null : '/links.json';

          return fetchJson(primaryUrl)
            .then(function (data) {
              if (data) {
                if (resolveFromData(data, currentHost, pathSlug)) return true;
                if (!TEMPLATE_ONLY && INLINE_LINKS[pathSlug] && performRedirect(INLINE_LINKS[pathSlug])) {
                  return true;
                }
                redirectToFallback(data.fallbackUrl || DEFAULT_FALLBACK_URL);
                return true;
              }
              if (secondaryUrl) {
                return fetchJson(secondaryUrl).then(function (localData) {
                  if (localData && resolveFromData(localData, currentHost, pathSlug)) return true;
                  if (!TEMPLATE_ONLY && INLINE_LINKS[pathSlug] && performRedirect(INLINE_LINKS[pathSlug])) {
                    return true;
                  }
                  redirectToFallback((localData && localData.fallbackUrl) || DEFAULT_FALLBACK_URL);
                  return false;
                });
              }
              if (!TEMPLATE_ONLY && INLINE_LINKS[pathSlug] && performRedirect(INLINE_LINKS[pathSlug])) {
                return true;
              }
              redirectToFallback(DEFAULT_FALLBACK_URL);
              return false;
            })
            .catch(function () {
              if (!TEMPLATE_ONLY && INLINE_LINKS[pathSlug] && performRedirect(INLINE_LINKS[pathSlug])) {
                return;
              }
              redirectToFallback(DEFAULT_FALLBACK_URL);
            });
        }

        if (CLOUDFLARE_WORKER_URL && isSafeHttpUrl(CLOUDFLARE_WORKER_URL)) {
          var workerEndpoint =
            CLOUDFLARE_WORKER_URL.replace(/\\/+$/, '') +
            '/r?d=' + encodeURIComponent(currentHost) +
            '&s=' + encodeURIComponent(pathSlug);
          fetchJson(workerEndpoint)
            .then(function (res) {
              if (res && typeof res === 'object') {
                if (res.found && isSafeHttpUrl(res.url)) {
                  performRedirect({ url: res.url, title: res.title, delay: res.delay });
                  return;
                }
                redirectToFallback(res.fallbackUrl || DEFAULT_FALLBACK_URL);
                return;
              }
              runStaticFallback();
            })
            .catch(function () {
              runStaticFallback();
            });
          return;
        }

        runStaticFallback();
      })();
    </script>
  </body>
</html>
`;
}

export function generateRootIndexHtml(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { templateOnly?: boolean; workerUrl?: string }
): string {
  const templateOnly = Boolean(options?.templateOnly);
  const cleanWorkerUrl = String(options?.workerUrl || '').trim().replace(/\/+$/, '');
  const payload = templateOnly ? { links: {} } : buildLinksPayload(links, settings);
  const compactMap: Record<string, { url: string; title: string; delay: number }> = {};
  for (const [slug, data] of Object.entries(payload.links)) {
    compactMap[slug.toLowerCase()] = {
      url: data.url,
      title: data.title,
      delay: data.delay,
    };
  }
  const inlineMapJson = safeJsonForInlineScript(compactMap);
  const fallbackJson = safeJsonForInlineScript(
    settings.rootFallbackUrl.trim() || DEFAULT_FALLBACK_REDIRECT_URL
  );
  const domainHost = extractHost(settings.baseDomain);
  const configuredHostJson = safeJsonForInlineScript(domainHost);
  const hubHostJson = safeJsonForInlineScript(PRIMARY_HUB_HOST);
  const centralUrlJson = safeJsonForInlineScript(CENTRAL_LINKS_URL);
  const workerUrlJson = safeJsonForInlineScript(cleanWorkerUrl);
  const brandName = escapeHtml(settings.brandName || 'NewsCDN');
  const domainDisplay = escapeHtml(domainHost);

  const directoryHtml =
    !templateOnly && settings.showPublicDirectoryOnRoot
      ? `<ul class="list">${Object.entries(payload.links)
          .map(
            ([slug, item]) =>
              `<li><a href="/${escapeHtml(slug)}"><strong>${escapeHtml(item.title)}</strong><span>/${escapeHtml(slug)}</span></a></li>`
          )
          .join('')}</ul>`
      : `<p class="desc">Portal pengalihan tautan resmi <strong>${domainDisplay}</strong>. Gunakan tautan pendek yang valid untuk langsung diarahkan ke halaman tujuan.</p>`;

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${brandName} — Short Link Portal</title>
    <meta name="robots" content="noindex, nofollow" />
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #f8fafc;
        color: #0f172a;
      }
      .card {
        width: 100%;
        max-width: 520px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 28px;
        box-sizing: border-box;
      }
      .brand { font-size: 13px; font-weight: 600; color: #ea580c; margin-bottom: 8px; }
      h1 { font-size: 20px; margin: 0 0 10px; }
      .desc { font-size: 14px; color: #475569; line-height: 1.6; margin: 0; }
      .list { list-style: none; padding: 0; margin: 16px 0 0; display: grid; gap: 8px; }
      .list a {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        text-decoration: none;
        color: #0f172a;
        font-size: 14px;
      }
      .list a:hover { border-color: #ea580c; background: #fff7ed; }
      .list span { font-family: monospace; font-size: 12px; color: #64748b; }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="brand">${domainDisplay}</div>
      <h1>${brandName}</h1>
      ${directoryHtml}
    </main>
    <script>
      (function () {
        var CLOUDFLARE_WORKER_URL = ${workerUrlJson};
        var PRIMARY_HUB_HOST = ${hubHostJson};
        var CENTRAL_LINKS_URL = ${centralUrlJson};
        var CONFIGURED_HOST = ${configuredHostJson};
        var INLINE_LINKS = ${inlineMapJson};
        var DEFAULT_FALLBACK_URL = ${fallbackJson};
        var SHOW_DIRECTORY = ${!templateOnly && settings.showPublicDirectoryOnRoot ? 'true' : 'false'};
        var TEMPLATE_ONLY = ${templateOnly ? 'true' : 'false'};

        function normalizeSlug(raw) {
          try {
            return decodeURIComponent(String(raw || ''))
              .toLowerCase()
              .replace(/^\\/+|\\/+$/g, '');
          } catch (e) {
            return String(raw || '').toLowerCase().replace(/^\\/+|\\/+$/g, '');
          }
        }

        function normalizeHost(raw) {
          return String(raw || '')
            .trim()
            .toLowerCase()
            .replace(/^https?:\\/\\//i, '')
            .replace(/\\/.*$/, '');
        }

        function isSafeHttpUrl(url) {
          return typeof url === 'string' && /^https?:\\/\\//i.test(url.trim());
        }

        function redirectToFallback(configuredFallback) {
          var target = isSafeHttpUrl(configuredFallback)
            ? configuredFallback.trim()
            : DEFAULT_FALLBACK_URL;
          if (isSafeHttpUrl(target)) {
            window.location.replace(target);
          }
        }

        function fetchJson(url) {
          return fetch(url, { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; });
        }

        var params = new URLSearchParams(window.location.search);
        var querySlug = params.get('go') || params.get('s') || params.get('to') || '';
        var hashSlug = (window.location.hash || '').replace(/^#\\/?/, '');
        var candidate = normalizeSlug(querySlug || hashSlug);

        if (!candidate) {
          if (!SHOW_DIRECTORY) {
            redirectToFallback(DEFAULT_FALLBACK_URL);
          }
          return;
        }

        var currentHost = normalizeHost(window.location.hostname) || CONFIGURED_HOST || PRIMARY_HUB_HOST;

        function runStaticIndexLookup() {
          var primaryUrl = currentHost === PRIMARY_HUB_HOST ? '/links.json' : CENTRAL_LINKS_URL;
          return fetchJson(primaryUrl)
            .then(function (data) {
              if (data && typeof data === 'object') {
                var matched = null;
                if (data.byDomain && data.byDomain[currentHost]) {
                  matched = data.byDomain[currentHost][candidate] || null;
                }
                if (!matched && data.links) {
                  var dataHost = normalizeHost(data.domain);
                  if (!data.byDomain || !dataHost || dataHost === currentHost) {
                    matched = data.links[candidate] || null;
                  }
                }
                if (matched && matched.active !== false && isSafeHttpUrl(matched.url)) {
                  window.location.replace(matched.url);
                  return;
                }
                if (!TEMPLATE_ONLY && INLINE_LINKS[candidate] && isSafeHttpUrl(INLINE_LINKS[candidate].url)) {
                  window.location.replace(INLINE_LINKS[candidate].url);
                  return;
                }
                redirectToFallback(data.fallbackUrl || DEFAULT_FALLBACK_URL);
                return;
              }
              if (!TEMPLATE_ONLY && INLINE_LINKS[candidate] && isSafeHttpUrl(INLINE_LINKS[candidate].url)) {
                window.location.replace(INLINE_LINKS[candidate].url);
                return;
              }
              redirectToFallback(DEFAULT_FALLBACK_URL);
            })
            .catch(function () {
              if (!TEMPLATE_ONLY && INLINE_LINKS[candidate] && isSafeHttpUrl(INLINE_LINKS[candidate].url)) {
                window.location.replace(INLINE_LINKS[candidate].url);
              } else {
                redirectToFallback(DEFAULT_FALLBACK_URL);
              }
            });
        }

        if (CLOUDFLARE_WORKER_URL && isSafeHttpUrl(CLOUDFLARE_WORKER_URL)) {
          var workerEndpoint =
            CLOUDFLARE_WORKER_URL.replace(/\\/+$/, '') +
            '/r?d=' + encodeURIComponent(currentHost) +
            '&s=' + encodeURIComponent(candidate);
          fetchJson(workerEndpoint)
            .then(function (res) {
              if (res && typeof res === 'object') {
                if (res.found && isSafeHttpUrl(res.url)) {
                  window.location.replace(res.url);
                  return;
                }
                redirectToFallback(res.fallbackUrl || DEFAULT_FALLBACK_URL);
                return;
              }
              runStaticIndexLookup();
            })
            .catch(function () {
              runStaticIndexLookup();
            });
          return;
        }

        runStaticIndexLookup();
      })();
    </script>
  </body>
</html>
`;
}

export function generateReadmeMd(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { combineAllDomains?: boolean; workerUrl?: string }
): string {
  const payload = buildLinksPayload(links, settings, options);
  const domain = sanitizeDomain(settings.baseDomain);
  const host = extractHost(domain);
  const repoHint = host.endsWith('.github.io') ? `${host.split('.')[0]}/${host}` : host;
  const firstSlug = Object.keys(payload.links)[0] || 'promo-shopee';
  const cleanWorkerUrl = String(options?.workerUrl || '').trim().replace(/\/+$/, '');

  if (cleanWorkerUrl) {
    return `# Short Link Redirect (Cloudflare Workers + D1 — Otomatis & Gratis)

Paket ini sudah terhubung langsung ke Cloudflare Worker + D1:
**\`${cleanWorkerUrl}\`**

Setiap kali Anda membuat, mengubah, atau menghapus short link di dashboard \`https://newscdn.github.io\`, link langsung aktif **< 1 detik** di seluruh domain (\`newscdn.github.io\`, \`cdnnews.github.io\`, \`cdnbaru.github.io\`) tanpa upload ulang \`links.json\` dan **0 kuota Firestore** untuk pengunjung.

## File yang Disertakan

1. \`404.html\` — Router instan ke Cloudflare D1 (dengan fallback \`links.json\` & link fallback jika slug tidak ditemukan).
2. \`index.html\` — Halaman beranda & router query parameter (\`${domain}/?go=${firstSlug}\`).
3. \`links.json\` — Cadangan statis berisi seluruh short link aktif (${payload.totalActive} tautan).
4. \`.nojekyll\` — Memastikan GitHub Pages menyajikan semua folder dan file tanpa diproses Jekyll.

## Cara Pasang (Cukup 1 Kali)

1. Unggah file di paket ini ke root repository **\`${repoHint}\`** (branch \`main\`).
2. Selesai! Selanjutnya Anda tidak perlu upload file lagi.
`;
  }

  return `# Short Link Redirect (Mode Statis Penuh — 0 Kuota Firestore)

Paket ini menggunakan **file statis \`links.json\` terpusat** di \`https://newscdn.github.io/links.json\`, sehingga **tidak memakai kuota baca Firestore** untuk pengunjung maupun bot/crawler.

## File yang Disertakan

1. \`links.json\` — Database JSON terpusat berisi seluruh short link aktif (${payload.totalActive} tautan).
2. \`404.html\` — Router statis untuk semua path (termasuk slug \`.mp4\`, \`.jpg\`, dll.) yang membaca \`links.json\` tanpa Firestore, plus redirect otomatis ke link fallback jika slug tidak ditemukan.
3. \`index.html\` — Halaman beranda & router query parameter (\`${domain}/?go=${firstSlug}\`).
4. \`<slug>/index.html\` — Halaman statis **HTTP 200 OK** beserta OpenGraph meta tag (preview WhatsApp / Telegram).
5. \`.nojekyll\` — Memastikan GitHub Pages menyajikan semua folder dan file tanpa diproses Jekyll.

## Cara Update Short Link (Sangat Cepat)

1. Buat/edit link di dashboard \`https://newscdn.github.io\`.
2. Klik tombol **Unduh \`links.json\`** di bagian atas dashboard.
3. Unggah & timpa file \`links.json\` di root repository **\`${repoHint}\`** (branch \`main\`).
4. Dalam ±1 menit, **semua domain** (\`newscdn.github.io\`, \`cdnnews.github.io\`, \`cdnbaru.github.io\`, dll.) otomatis ikut terbarui tanpa perlu mengunggah ulang repo domain lainnya.
`;
}

export async function exportGitHubPagesZip(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { combineAllDomains?: boolean; workerUrl?: string }
): Promise<Blob> {
  const combineAll = Boolean(options?.combineAllDomains);
  const workerUrl = String(options?.workerUrl || '').trim().replace(/\/+$/, '');
  const zip = new JSZip();

  zip.file('index.html', generateRootIndexHtml(links, settings, { workerUrl }));
  zip.file('404.html', generate404Html(links, settings, { workerUrl }));
  zip.file('links.json', generateLinksJson(links, settings, { combineAllDomains: combineAll }));
  zip.file('.nojekyll', '');
  zip.file(
    'README.md',
    generateReadmeMd(links, settings, { combineAllDomains: combineAll, workerUrl })
  );

  const targetHost = extractHost(settings.baseDomain);
  for (const item of links) {
    if (!item.active) continue;
    if (extractHost(getLinkDomain(item, settings)) !== targetHost) continue;
    const fullPath = getFullSlugPath(settings, item.slug);
    if (!fullPath) continue;

    if (/\.(html?)$/i.test(fullPath)) {
      zip.file(fullPath, generateStaticSlugHtml(item, settings));
    } else if (/\.[a-z0-9]{1,8}$/i.test(fullPath)) {
      // Slug berekstensi non-HTML (misalnya .mp4, .jpg, .pdf) ditangani langsung oleh 404.html + Cloudflare D1 / links.json
      continue;
    } else {
      zip.file(`${fullPath}/index.html`, generateStaticSlugHtml(item, settings));
    }
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function exportRedirectTemplateZip(
  domainUrl: string,
  settings: DomainSettings,
  options?: { workerUrl?: string }
): Promise<Blob> {
  const cleanDomain = sanitizeDomain(domainUrl);
  const host = extractHost(cleanDomain);
  const repoHint = host.endsWith('.github.io') ? `${host.split('.')[0]}/${host}` : host;
  const workerUrl = String(options?.workerUrl || '').trim().replace(/\/+$/, '');
  const scopedSettings: DomainSettings = {
    ...settings,
    baseDomain: cleanDomain,
    showPublicDirectoryOnRoot: false,
  };

  const zip = new JSZip();
  zip.file('404.html', generate404Html([], scopedSettings, { templateOnly: true, workerUrl }));
  zip.file('index.html', generateRootIndexHtml([], scopedSettings, { templateOnly: true, workerUrl }));
  zip.file('.nojekyll', '');
  zip.file(
    'README.md',
    workerUrl
      ? `# Template Redirect Instan (Cloudflare Workers + D1) untuk ${cleanDomain}

Repository ini hanya berfungsi sebagai domain redirect ringan (tanpa dashboard, **0 kuota Firestore**).
Semua short link dibaca langsung secara real-time dari Cloudflare Worker + D1:
**\`${workerUrl}\`**

## Cara Pasang (Cukup 1 Kali)

1. Buka repository GitHub \`${repoHint}\`.
2. Unggah 3 file ini ke root repository (branch \`main\`):
   - \`404.html\`
   - \`index.html\`
   - \`.nojekyll\`
3. Aktifkan GitHub Pages di **Settings → Pages → Deploy from branch (main / root)**.
4. Selesai! Semua short link baru untuk **${host}** langsung aktif otomatis dalam **< 1 detik** tanpa perlu upload ulang.
`
      : `# Template Redirect Statis (0 Kuota Firestore) untuk ${cleanDomain}

Repository ini hanya berfungsi sebagai domain redirect ringan (tanpa dashboard & tanpa memakai kuota Firestore).
Seluruh data short link dibaca otomatis dari file terpusat **https://newscdn.github.io/links.json**.

## Cara Pasang (Cukup 1 Kali)

1. Buka repository GitHub \`${repoHint}\`.
2. Unggah 3 file ini ke root repository (branch \`main\`):
   - \`404.html\`
   - \`index.html\`
   - \`.nojekyll\`
3. Aktifkan GitHub Pages di **Settings → Pages → Deploy from branch (main / root)**.
4. Selesai! Setiap kali Anda memperbarui **\`links.json\`** di \`newscdn/newscdn.github.io\`, semua short link untuk **${host}** langsung ikut aktif otomatis tanpa batas kuota.
`
  );

  return zip.generateAsync({ type: 'blob' });
}
