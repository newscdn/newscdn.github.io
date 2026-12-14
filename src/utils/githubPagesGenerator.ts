import JSZip from 'jszip';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_FALLBACK_REDIRECT_URL } from '../data/defaultData';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';
import { buildShortUrl, getFullSlugPath, sanitizeDomain, sanitizeSlug } from './urlHelpers';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForInlineScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export interface ExportedLinksPayload {
  domain: string;
  brandName: string;
  pathPrefix: string;
  generatedAt: string;
  totalActive: number;
  links: Record<
    string,
    {
      url: string;
      title: string;
      description: string;
      platform: string;
      delay: number;
      active: boolean;
    }
  >;
}

export function buildLinksPayload(
  links: ShortLinkItem[],
  settings: DomainSettings
): ExportedLinksPayload {
  const domain = sanitizeDomain(settings.baseDomain);
  const map: ExportedLinksPayload['links'] = {};

  for (const item of links) {
    if (!item.active) continue;
    const key = getFullSlugPath(settings, item.slug);
    if (!key) continue;
    map[key] = {
      url: item.targetUrl,
      title: item.title || item.slug,
      description: item.description || '',
      platform: item.platform,
      delay: item.delaySeconds,
      active: item.active,
    };
  }

  return {
    domain,
    brandName: settings.brandName || 'NewsCDN',
    pathPrefix: sanitizeSlug(settings.pathPrefix),
    generatedAt: new Date().toISOString(),
    totalActive: Object.keys(map).length,
    links: map,
  };
}

export function generateLinksJson(links: ShortLinkItem[], settings: DomainSettings): string {
  return JSON.stringify(buildLinksPayload(links, settings), null, 2);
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
  options?: { templateOnly?: boolean }
): string {
  const templateOnly = Boolean(options?.templateOnly);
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
  const projectIdJson = safeJsonForInlineScript(firebaseConfig.projectId);
  const databaseIdJson = safeJsonForInlineScript(firebaseConfig.firestoreDatabaseId);
  const apiKeyJson = safeJsonForInlineScript(firebaseConfig.apiKey);
  const domainHost = sanitizeDomain(settings.baseDomain).replace(/^https?:\/\//, '');
  const configuredHostJson = safeJsonForInlineScript(domainHost.toLowerCase());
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
        var PROJECT_ID = ${projectIdJson};
        var DATABASE_ID = ${databaseIdJson};
        var API_KEY = ${apiKeyJson};
        var CONFIGURED_HOST = ${configuredHostJson};
        var INLINE_LINKS = ${inlineMapJson};
        var FALLBACK_URL = ${fallbackJson};

        function normalizeSlug(raw) {
          try {
            return decodeURIComponent(String(raw || ''))
              .toLowerCase()
              .replace(/^\\/+|\\/+$/g, '');
          } catch (e) {
            return String(raw || '').toLowerCase().replace(/^\\/+|\\/+$/g, '');
          }
        }

        function toBase64Url(text) {
          var bytes = new TextEncoder().encode(text);
          var binary = '';
          for (var i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          return btoa(binary)
            .replace(/\\+/g, '-')
            .replace(/\\//g, '_')
            .replace(/=+$/g, '')
            .slice(0, 128);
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

        function redirectToFallback() {
          var configEndpoint =
            'https://firestore.googleapis.com/v1/projects/' +
            encodeURIComponent(PROJECT_ID) +
            '/databases/' +
            encodeURIComponent(DATABASE_ID) +
            '/documents/publicConfig/site?key=' +
            encodeURIComponent(API_KEY);

          fetch(configEndpoint, { cache: 'no-store' })
            .then(function (res) {
              if (!res.ok) throw new Error('no config');
              return res.json();
            })
            .then(function (doc) {
              var fields = (doc && doc.fields) || {};
              var configured = fields.fallbackUrl ? fields.fallbackUrl.stringValue : '';
              var target = isSafeHttpUrl(configured) ? configured.trim() : FALLBACK_URL;
              if (isSafeHttpUrl(target)) {
                window.location.replace(target);
              }
            })
            .catch(function () {
              if (isSafeHttpUrl(FALLBACK_URL)) {
                window.location.replace(FALLBACK_URL);
              }
            });
        }

        var TEMPLATE_ONLY = ${templateOnly ? 'true' : 'false'};

        function checkStaticFallback(pathSlug) {
          if (TEMPLATE_ONLY) {
            return Promise.resolve(false);
          }
          if (INLINE_LINKS[pathSlug] && performRedirect(INLINE_LINKS[pathSlug])) {
            return Promise.resolve(true);
          }
          return fetch('/links.json', { cache: 'no-store' })
            .then(function (res) {
              if (!res.ok) throw new Error('not found');
              return res.json();
            })
            .then(function (data) {
              var links = (data && data.links) || {};
              var matched = links[pathSlug];
              if (!matched) {
                var keys = Object.keys(links);
                for (var i = 0; i < keys.length; i++) {
                  if (normalizeSlug(keys[i]) === pathSlug) {
                    matched = links[keys[i]];
                    break;
                  }
                }
              }
              if (matched && matched.active !== false && performRedirect(matched)) {
                return true;
              }
              return false;
            })
            .catch(function () {
              return false;
            });
        }

        function fetchRedirectDoc(keyStr) {
          var docId = toBase64Url(keyStr);
          var endpoint =
            'https://firestore.googleapis.com/v1/projects/' +
            encodeURIComponent(PROJECT_ID) +
            '/databases/' +
            encodeURIComponent(DATABASE_ID) +
            '/documents/redirects/' +
            encodeURIComponent(docId) +
            '?key=' +
            encodeURIComponent(API_KEY);

          return fetch(endpoint, { cache: 'no-store' })
            .then(function (res) {
              if (!res.ok) return null;
              return res.json();
            })
            .catch(function () {
              return null;
            });
        }

        function getDocStatus(doc) {
          if (!doc || !doc.fields) return 'missing';
          var fields = doc.fields;
          var active = fields.active ? fields.active.booleanValue : false;
          if (active !== true) return 'inactive';
          var targetUrl = fields.targetUrl ? fields.targetUrl.stringValue : '';
          var title = fields.title ? fields.title.stringValue : '';
          var delayVal = fields.delaySeconds
            ? Number(fields.delaySeconds.integerValue || fields.delaySeconds.doubleValue || 0)
            : 0;
          return performRedirect({ url: targetUrl, title: title, delay: delayVal })
            ? 'redirected'
            : 'inactive';
        }

        var pathSlug = normalizeSlug(window.location.pathname);
        if (!pathSlug) {
          window.location.replace('/');
          return;
        }

        var currentHost = String(window.location.hostname || '').toLowerCase() || CONFIGURED_HOST;
        var brandEl = document.getElementById('brand-host');
        if (brandEl && currentHost) {
          brandEl.textContent = currentHost;
        }

        var scopedKey = currentHost ? currentHost + '/' + pathSlug : pathSlug;

        fetchRedirectDoc(scopedKey)
          .then(function (doc) {
            var status = getDocStatus(doc);
            if (status === 'redirected') return true;
            if (status === 'inactive') return false;
            return checkStaticFallback(pathSlug);
          })
          .then(function (handled) {
            if (handled === false) redirectToFallback();
          })
          .catch(function () {
            checkStaticFallback(pathSlug).then(function (ok) {
              if (!ok) redirectToFallback();
            });
          });
      })();
    </script>
  </body>
</html>
`;
}

export function generateRootIndexHtml(
  links: ShortLinkItem[],
  settings: DomainSettings,
  options?: { templateOnly?: boolean }
): string {
  const templateOnly = Boolean(options?.templateOnly);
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
  const projectIdJson = safeJsonForInlineScript(firebaseConfig.projectId);
  const databaseIdJson = safeJsonForInlineScript(firebaseConfig.firestoreDatabaseId);
  const apiKeyJson = safeJsonForInlineScript(firebaseConfig.apiKey);
  const domainHost = sanitizeDomain(settings.baseDomain).replace(/^https?:\/\//, '');
  const configuredHostJson = safeJsonForInlineScript(domainHost.toLowerCase());
  const brandName = escapeHtml(settings.brandName || 'NewsCDN');
  const domainDisplay = escapeHtml(domainHost);

  const directoryHtml = settings.showPublicDirectoryOnRoot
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
        var PROJECT_ID = ${projectIdJson};
        var DATABASE_ID = ${databaseIdJson};
        var API_KEY = ${apiKeyJson};
        var CONFIGURED_HOST = ${configuredHostJson};
        var INLINE_LINKS = ${inlineMapJson};
        var FALLBACK_URL = ${fallbackJson};
        var SHOW_DIRECTORY = ${!templateOnly && settings.showPublicDirectoryOnRoot ? 'true' : 'false'};
        var TEMPLATE_ONLY = ${templateOnly ? 'true' : 'false'};

        function toBase64Url(text) {
          var bytes = new TextEncoder().encode(text);
          var binary = '';
          for (var i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          return btoa(binary)
            .replace(/\\+/g, '-')
            .replace(/\\//g, '_')
            .replace(/=+$/g, '')
            .slice(0, 128);
        }

        function isSafeHttpUrl(url) {
          return typeof url === 'string' && /^https?:\\/\\//i.test(url.trim());
        }

        function redirectToFallback() {
          var configEndpoint =
            'https://firestore.googleapis.com/v1/projects/' +
            encodeURIComponent(PROJECT_ID) +
            '/databases/' +
            encodeURIComponent(DATABASE_ID) +
            '/documents/publicConfig/site?key=' +
            encodeURIComponent(API_KEY);

          fetch(configEndpoint, { cache: 'no-store' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (doc) {
              var fields = (doc && doc.fields) || {};
              var configured = fields.fallbackUrl ? fields.fallbackUrl.stringValue : '';
              var target = isSafeHttpUrl(configured) ? configured.trim() : FALLBACK_URL;
              if (isSafeHttpUrl(target)) {
                window.location.replace(target);
              }
            })
            .catch(function () {
              if (isSafeHttpUrl(FALLBACK_URL)) {
                window.location.replace(FALLBACK_URL);
              }
            });
        }

        var params = new URLSearchParams(window.location.search);
        var querySlug = params.get('go') || params.get('s') || params.get('to') || '';
        var hashSlug = (window.location.hash || '').replace(/^#\\/?/, '');
        var candidate = (querySlug || hashSlug).toLowerCase().replace(/^\\/+|\\/+$/g, '');

        if (!candidate) {
          if (!SHOW_DIRECTORY) {
            redirectToFallback();
          }
          return;
        }

        var currentHost = String(window.location.hostname || '').toLowerCase() || CONFIGURED_HOST;
        var docId = toBase64Url((currentHost ? currentHost + '/' : '') + candidate);
        var endpoint =
          'https://firestore.googleapis.com/v1/projects/' +
          encodeURIComponent(PROJECT_ID) +
          '/databases/' +
          encodeURIComponent(DATABASE_ID) +
          '/documents/redirects/' +
          encodeURIComponent(docId) +
          '?key=' +
          encodeURIComponent(API_KEY);

        fetch(endpoint, { cache: 'no-store' })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (doc) {
            if (doc && doc.fields) {
              var active = doc.fields.active ? doc.fields.active.booleanValue : false;
              var targetUrl = doc.fields.targetUrl ? doc.fields.targetUrl.stringValue : '';
              if (active === true && isSafeHttpUrl(targetUrl)) {
                window.location.replace(targetUrl);
                return true;
              }
              redirectToFallback();
              return true;
            }
            if (TEMPLATE_ONLY) {
              redirectToFallback();
              return false;
            }
            if (INLINE_LINKS[candidate] && isSafeHttpUrl(INLINE_LINKS[candidate].url)) {
              window.location.replace(INLINE_LINKS[candidate].url);
              return true;
            }
            return fetch('/links.json', { cache: 'no-store' })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (data) {
                var entry = data && data.links && data.links[candidate];
                if (entry && isSafeHttpUrl(entry.url) && entry.active !== false) {
                  window.location.replace(entry.url);
                  return true;
                }
                redirectToFallback();
                return false;
              });
          })
          .catch(function () {
            if (INLINE_LINKS[candidate] && isSafeHttpUrl(INLINE_LINKS[candidate].url)) {
              window.location.replace(INLINE_LINKS[candidate].url);
            } else {
              redirectToFallback();
            }
          });
      })();
    </script>
  </body>
</html>
`;
}

export function generateReadmeMd(links: ShortLinkItem[], settings: DomainSettings): string {
  const activeLinks = links.filter((l) => l.active);
  const domain = sanitizeDomain(settings.baseDomain);
  const host = domain.replace(/^https?:\/\//, '');
  const repoHint = host.endsWith('.github.io') ? `${host.split('.')[0]}/${host}` : host;
  const exampleSlug = activeLinks[0]
    ? getFullSlugPath(settings, activeLinks[0].slug)
    : 'promo-shopee';

  return `# Short Link Redirect untuk ${domain}

Paket file statis ini dibuat agar domain **${domain}** dapat berfungsi sebagai pemendek tautan langsung di **GitHub Pages** dengan **sinkronisasi real-time otomatis** ke database dashboard Anda.

## File yang Disertakan

1. \`404.html\` — Router real-time yang langsung mengecek Firestore untuk domain \`${host}\` setiap kali ada pengunjung (termasuk slug baru yang dibuat nanti di dashboard atau slug berekstensi \`.mp4\` / \`.jpg\`), plus fallback otomatis ke link Adsterra jika slug tidak ditemukan.
2. \`index.html\` — Halaman beranda & router query parameter (\`${domain}/?go=${exampleSlug}\`) yang juga tersinkron real-time ke Firestore.
3. \`links.json\` — Cadangan data JSON tautan aktif saat file diekspor (${activeLinks.length} tautan).
4. \`<slug>/index.html\` — Halaman statis berstatus **HTTP 200 OK** beserta OpenGraph meta tag untuk preview rapi di WhatsApp / Telegram.
5. \`.nojekyll\` — Memastikan GitHub Pages menyajikan semua folder dan file tanpa diproses Jekyll.

## Cara Upload & Sinkronisasi ke GitHub (${domain})

1. Buka repository GitHub untuk domain ini (\`${repoHint}\`).
2. Ekstrak seluruh isi file ZIP ini ke komputer Anda.
3. Unggah semua file (\`404.html\`, \`index.html\`, \`links.json\`, \`.nojekyll\`, dan folder jika ada) ke root repository (branch \`main\`) lalu commit.
4. Aktifkan GitHub Pages di **Settings → Pages → Deploy from branch (main / root)**.
5. **Sinkronisasi Otomatis Aktif**: Setelah upload pertama ini selesai, setiap short link baru atau perubahan link untuk **${host}** yang Anda buat di dashboard \`https://newscdn.github.io\` akan **otomatis aktif dalam hitungan detik** tanpa perlu mengunggah ulang ZIP.
`;
}

export async function exportGitHubPagesZip(
  links: ShortLinkItem[],
  settings: DomainSettings
): Promise<Blob> {
  const zip = new JSZip();

  zip.file('index.html', generateRootIndexHtml(links, settings));
  zip.file('404.html', generate404Html(links, settings));
  zip.file('links.json', generateLinksJson(links, settings));
  zip.file('.nojekyll', '');
  zip.file('README.md', generateReadmeMd(links, settings));

  for (const item of links) {
    if (!item.active) continue;
    const fullPath = getFullSlugPath(settings, item.slug);
    if (!fullPath) continue;

    if (/\.(html?)$/i.test(fullPath)) {
      zip.file(fullPath, generateStaticSlugHtml(item, settings));
    } else if (/\.[a-z0-9]{1,8}$/i.test(fullPath)) {
      // Slug berekstensi non-HTML (misalnya .mp4, .jpg, .pdf) ditangani langsung oleh 404.html + links.json
      // agar GitHub Pages tidak memaksa redirect 301 ke trailing slash atau mengirim Content-Type media.
      continue;
    } else {
      zip.file(`${fullPath}/index.html`, generateStaticSlugHtml(item, settings));
    }
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function exportRedirectTemplateZip(
  domainUrl: string,
  settings: DomainSettings
): Promise<Blob> {
  const cleanDomain = sanitizeDomain(domainUrl);
  const host = cleanDomain.replace(/^https?:\/\//, '');
  const repoHint = host.endsWith('.github.io') ? `${host.split('.')[0]}/${host}` : host;
  const scopedSettings: DomainSettings = {
    ...settings,
    baseDomain: cleanDomain,
    showPublicDirectoryOnRoot: false,
  };

  const zip = new JSZip();
  zip.file('404.html', generate404Html([], scopedSettings, { templateOnly: true }));
  zip.file('index.html', generateRootIndexHtml([], scopedSettings, { templateOnly: true }));
  zip.file('.nojekyll', '');
  zip.file(
    'README.md',
    `# Template Redirect Khusus untuk ${cleanDomain}

Repository ini hanya berfungsi sebagai domain redirect ringan (tanpa aplikasi dashboard).
Dashboard utama tetap berada di **https://newscdn.github.io**.

## Cara Pasang (Cukup 1 Kali)

1. Buka repository GitHub \`${repoHint}\`.
2. Unggah 3 file ini ke root repository (branch \`main\`):
   - \`404.html\`
   - \`index.html\`
   - \`.nojekyll\`
3. Aktifkan GitHub Pages di **Settings → Pages → Deploy from branch (main / root)**.
4. Selesai! Semua short link untuk **${host}** yang dibuat/diubah di dashboard **https://newscdn.github.io** akan otomatis langsung berfungsi dan mengarah ke URL tujuan secara real-time.
`
  );

  return zip.generateAsync({ type: 'blob' });
}
