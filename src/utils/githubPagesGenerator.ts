import JSZip from 'jszip';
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
  const shortUrl = buildShortUrl(settings, link.slug, 'folder-200');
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

export function generate404Html(links: ShortLinkItem[], settings: DomainSettings): string {
  const payload = buildLinksPayload(links, settings);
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
    settings.rootFallbackUrl.trim() || 'https://asiafilm.org/4/8796685a7ba81bc75caa1606d8681caf'
  );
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
      <div class="brand">${brandName}</div>
      <h1 id="heading">Memeriksa tautan tujuan...</h1>
      <p id="message">Mohon tunggu sebentar, Anda sedang diarahkan ke halaman tujuan.</p>
      <a class="btn" id="action-link" href="/" style="display:none;">Buka Halaman Tujuan</a>
    </main>
    <script>
      (function () {
        var INLINE_LINKS = ${inlineMapJson};
        var FALLBACK_URL = ${fallbackJson};

        function normalizeSlug(raw) {
          return String(raw || '')
            .toLowerCase()
            .replace(/^\\/+|\\/+$/g, '');
        }

        function performRedirect(entry) {
          if (!entry || !entry.url) return false;
          var btn = document.getElementById('action-link');
          var heading = document.getElementById('heading');
          var message = document.getElementById('message');
          if (heading) heading.textContent = entry.title || 'Mengalihkan ke tujuan';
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

        function showNotFound() {
          if (FALLBACK_URL) {
            window.location.replace(FALLBACK_URL);
            return;
          }
          var heading = document.getElementById('heading');
          var message = document.getElementById('message');
          var btn = document.getElementById('action-link');
          if (heading) heading.textContent = 'Short link tidak ditemukan';
          if (message) {
            message.textContent = 'Tautan yang Anda buka belum terdaftar atau sudah dinonaktifkan.';
          }
          if (btn) {
            btn.textContent = 'Kembali ke Beranda';
            btn.href = '/';
            btn.style.display = 'inline-block';
          }
        }

        var pathSlug = normalizeSlug(window.location.pathname);
        if (pathSlug && INLINE_LINKS[pathSlug]) {
          performRedirect(INLINE_LINKS[pathSlug]);
          return;
        }

        // Fallback: cek links.json terbaru di root GitHub Pages
        fetch('/links.json', { cache: 'no-store' })
          .then(function (res) {
            if (!res.ok) throw new Error('not found');
            return res.json();
          })
          .then(function (data) {
            var links = (data && data.links) || {};
            var matched = links[pathSlug] || links[normalizeSlug(window.location.pathname)];
            if (!matched) {
              // Cek pencocokan case-insensitive
              var keys = Object.keys(links);
              for (var i = 0; i < keys.length; i++) {
                if (normalizeSlug(keys[i]) === pathSlug) {
                  matched = links[keys[i]];
                  break;
                }
              }
            }
            if (matched && matched.active !== false) {
              performRedirect(matched);
            } else {
              showNotFound();
            }
          })
          .catch(function () {
            showNotFound();
          });
      })();
    </script>
  </body>
</html>
`;
}

export function generateRootIndexHtml(links: ShortLinkItem[], settings: DomainSettings): string {
  const payload = buildLinksPayload(links, settings);
  const compactMap: Record<string, { url: string; title: string; delay: number }> = {};
  for (const [slug, data] of Object.entries(payload.links)) {
    compactMap[slug.toLowerCase()] = {
      url: data.url,
      title: data.title,
      delay: data.delay,
    };
  }
  const inlineMapJson = safeJsonForInlineScript(compactMap);
  const fallbackJson = safeJsonForInlineScript(settings.rootFallbackUrl.trim());
  const brandName = escapeHtml(settings.brandName || 'NewsCDN');
  const domainDisplay = escapeHtml(sanitizeDomain(settings.baseDomain).replace(/^https?:\/\//, ''));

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
        var INLINE_LINKS = ${inlineMapJson};
        var FALLBACK_URL = ${fallbackJson};
        var params = new URLSearchParams(window.location.search);
        var querySlug = params.get('go') || params.get('s') || params.get('to') || '';
        var hashSlug = (window.location.hash || '').replace(/^#\\/?/, '');
        var candidate = (querySlug || hashSlug).toLowerCase().replace(/^\\/+|\\/+$/g, '');

        if (candidate && INLINE_LINKS[candidate]) {
          window.location.replace(INLINE_LINKS[candidate].url);
          return;
        }
        if (candidate) {
          fetch('/links.json', { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              var entry = data && data.links && data.links[candidate];
              if (entry && entry.url && entry.active !== false) {
                window.location.replace(entry.url);
              }
            })
            .catch(function () {});
          return;
        }
        if (FALLBACK_URL) {
          window.location.replace(FALLBACK_URL);
        }
      })();
    </script>
  </body>
</html>
`;
}

export function generateReadmeMd(links: ShortLinkItem[], settings: DomainSettings): string {
  const activeLinks = links.filter((l) => l.active);
  const domain = sanitizeDomain(settings.baseDomain);
  const exampleSlug = activeLinks[0]
    ? getFullSlugPath(settings, activeLinks[0].slug)
    : 'promo-shopee';

  return `# Short Link Redirect untuk ${domain}

Paket file statis ini dibuat agar domain **${domain}** dapat berfungsi sebagai pemendek tautan (short link & affiliate redirect) langsung di **GitHub Pages** tanpa server tambahan.

## File yang Disertakan

1. \`index.html\` — Halaman utama & router query parameter (\`${domain}/?go=${exampleSlug}\`).
2. \`404.html\` — Router otomatis untuk semua path (\`${domain}/${exampleSlug}\`), termasuk slug berakhiran ekstensi seperti \`.mp4\` atau \`.jpg\`, sehingga langsung redirect tanpa trailing slash.
3. \`links.json\` — Database JSON seluruh tautan aktif (${activeLinks.length} tautan). File ini juga bisa di-import kembali ke dashboard kapan saja.
4. \`<slug>/index.html\` — Halaman redirect statis berstatus **HTTP 200 OK** (untuk slug tanpa ekstensi, atau file \`.html\` langsung) lengkap dengan OpenGraph meta tag agar preview link muncul rapi saat dibagikan ke WhatsApp / Telegram.
5. \`.nojekyll\` — Memastikan GitHub Pages menyajikan semua folder dan file tanpa diproses Jekyll.

## Cara Upload ke GitHub (${domain})

1. Buka repository GitHub Anda (\`newscdn/newscdn.github.io\`).
2. Ekstrak seluruh isi file ZIP ini ke folder komputer Anda.
3. Klik **Add file → Upload files** di repository GitHub (atau lakukan \`git add . && git commit -m "Update short links" && git push\`).
4. Pastikan GitHub Pages aktif di menu **Settings → Pages → Deploy from branch (main / root)**.
5. Setelah 1–2 menit, uji coba tautan Anda: \`${domain}/${exampleSlug}\`.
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
