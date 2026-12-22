import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileCode2,
  FolderArchive,
  RefreshCw,
  Upload,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';
import {
  exportGitHubPagesZip,
  exportRedirectTemplateZip,
  generate404Html,
  generateLinksJson,
  generateRootIndexHtml,
  generateStaticSlugHtml,
} from '../utils/githubPagesGenerator';
import {
  detectPlatform,
  getFullSlugPath,
  getLinkDomain,
  isValidHttpUrl,
  normalizeDomainList,
  sanitizeDomain,
  sanitizeSlug,
} from '../utils/urlHelpers';

interface ExportViewProps {
  links: ShortLinkItem[];
  settings: DomainSettings;
  workerUrl: string;
  onImportLinks: (imported: ShortLinkItem[]) => void;
}

type FileTab = '404' | 'links' | 'index' | 'slug';

export function ExportView({ links, settings, workerUrl, onImportLinks }: ExportViewProps) {
  const domainOptions = useMemo(
    () => normalizeDomainList(settings.domains, settings.baseDomain),
    [settings.domains, settings.baseDomain]
  );
  const [selectedDomainFilter, setSelectedDomainFilter] = useState<string>('all');

  useEffect(() => {
    if (selectedDomainFilter !== 'all' && !domainOptions.includes(selectedDomainFilter)) {
      setSelectedDomainFilter(sanitizeDomain(settings.baseDomain));
    }
  }, [domainOptions, selectedDomainFilter, settings.baseDomain]);

  const scopedLinks = useMemo(
    () =>
      selectedDomainFilter === 'all'
        ? links
        : links.filter((l) => getLinkDomain(l, settings) === selectedDomainFilter),
    [links, selectedDomainFilter, settings]
  );

  const scopedSettings = useMemo<DomainSettings>(
    () =>
      selectedDomainFilter === 'all'
        ? settings
        : { ...settings, baseDomain: selectedDomainFilter },
    [settings, selectedDomainFilter]
  );

  const activeLinks = useMemo(() => scopedLinks.filter((l) => l.active), [scopedLinks]);
  const [selectedTab, setSelectedTab] = useState<FileTab>('404');
  const [selectedSlugId, setSelectedSlugId] = useState<string>(activeLinks[0]?.id ?? '');
  const [copiedCode, setCopiedCode] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [importMessage, setImportMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [isFetchingRemote, setIsFetchingRemote] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const domain = sanitizeDomain(scopedSettings.baseDomain);
  const domainHost = domain.replace(/^https?:\/\//, '');
  const repoHint = domainHost.endsWith('.github.io')
    ? `${domainHost.split('.')[0]}/${domainHost}`
    : domainHost;

  const selectedLink =
    activeLinks.find((l) => l.id === selectedSlugId) ?? activeLinks[0] ?? null;

  const isCombined = selectedDomainFilter === 'all';

  const currentCode = useMemo(() => {
    if (selectedTab === '404') return generate404Html(scopedLinks, scopedSettings, { workerUrl });
    if (selectedTab === 'links') {
      return generateLinksJson(scopedLinks, scopedSettings, { combineAllDomains: isCombined });
    }
    if (selectedTab === 'index') {
      return generateRootIndexHtml(scopedLinks, scopedSettings, { workerUrl });
    }
    if (selectedTab === 'slug' && selectedLink) {
      return generateStaticSlugHtml(selectedLink, scopedSettings);
    }
    return '// Pilih atau aktifkan minimal 1 short link untuk domain ini terlebih dahulu.';
  }, [selectedTab, scopedLinks, scopedSettings, selectedLink, isCombined, workerUrl]);

  const currentFileName = useMemo(() => {
    if (selectedTab === '404') return '404.html';
    if (selectedTab === 'links') return 'links.json';
    if (selectedTab === 'index') return 'index.html';
    if (selectedTab === 'slug' && selectedLink) {
      return `${getFullSlugPath(scopedSettings, selectedLink.slug)}/index.html`;
    }
    return 'index.html';
  }, [selectedTab, selectedLink, scopedSettings]);

  const handleDownloadCentralLinksJson = () => {
    const content = generateLinksJson(links, settings, { combineAllDomains: true });
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'links.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      const blob = await exportGitHubPagesZip(scopedLinks, scopedSettings, {
        combineAllDomains: isCombined,
        workerUrl,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cleanHost = domainHost.replace(/[^a-z0-9.-]/gi, '-');
      a.download = `${cleanHost}-shortlinks.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsZipping(false);
    }
  };

  const handleDownloadTemplateOnly = async () => {
    setIsZipping(true);
    try {
      const blob = await exportRedirectTemplateZip(domain, scopedSettings, { workerUrl });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cleanHost = domainHost.replace(/[^a-z0-9.-]/gi, '-');
      a.download = `${cleanHost}-template-redirect.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsZipping(false);
    }
  };

  const handleDownloadSingleFile = () => {
    const mime =
      selectedTab === 'links' ? 'application/json;charset=utf-8' : 'text/html;charset=utf-8';
    const blob = new Blob([currentCode], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFileName.split('/').pop() || 'file.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Abaikan jika clipboard diblokir
    }
  };

  const parseAndImportJson = (rawText: string) => {
    try {
      const parsed = JSON.parse(rawText);
      const hasByDomain = parsed?.byDomain && typeof parsed.byDomain === 'object';
      const rawMap = parsed?.links;
      if (!hasByDomain && (!rawMap || typeof rawMap !== 'object')) {
        setImportMessage({
          type: 'err',
          text: 'Format JSON tidak valid. Pastikan file memiliki properti "byDomain" atau "links".',
        });
        return;
      }

      const now = new Date().toISOString();
      const prefix = sanitizeSlug(scopedSettings.pathPrefix);
      const fallbackDomain = isValidHttpUrl(String(parsed?.domain || ''))
        ? sanitizeDomain(String(parsed.domain))
        : domain;
      const items: ShortLinkItem[] = [];

      const pushMap = (entries: Record<string, any>, targetDomain: string) => {
        for (const [rawSlug, entry] of Object.entries(entries)) {
          const targetUrl = String(entry?.url || '').trim();
          if (!isValidHttpUrl(targetUrl)) continue;
          let cleanSlug = sanitizeSlug(rawSlug);
          if (prefix && cleanSlug.startsWith(`${prefix}/`)) {
            cleanSlug = cleanSlug.slice(prefix.length + 1);
          }
          if (!cleanSlug) continue;

          items.push({
            id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            slug: cleanSlug,
            linkDomain: targetDomain,
            baseUrl: targetUrl,
            targetUrl,
            title: String(entry?.title || cleanSlug),
            description: String(entry?.description || ''),
            platform: entry?.platform || detectPlatform(targetUrl),
            category: 'Umum',
            delaySeconds: Number(entry?.delay) || 0,
            active: entry?.active !== false,
            utmSource: '',
            utmMedium: '',
            utmCampaign: '',
            shopeeSubId: '',
            createdAt: now,
            updatedAt: now,
          });
        }
      };

      if (hasByDomain) {
        for (const [hostKey, domainEntries] of Object.entries(parsed.byDomain as Record<string, any>)) {
          if (domainEntries && typeof domainEntries === 'object') {
            pushMap(domainEntries, sanitizeDomain(hostKey));
          }
        }
      } else if (rawMap && typeof rawMap === 'object') {
        pushMap(rawMap as Record<string, any>, fallbackDomain);
      }

      if (items.length === 0) {
        setImportMessage({
          type: 'err',
          text: 'Tidak ditemukan tautan valid di dalam file JSON.',
        });
        return;
      }

      onImportLinks(items);
      setImportMessage({
        type: 'ok',
        text: `Berhasil mengimpor ${items.length} short link dari links.json.`,
      });
    } catch {
      setImportMessage({
        type: 'err',
        text: 'File gagal dibaca. Pastikan isinya berupa JSON yang valid.',
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        parseAndImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleFetchFromDomain = async () => {
    setIsFetchingRemote(true);
    setImportMessage(null);
    try {
      const res = await fetch(`${domain}/links.json`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const text = await res.text();
      parseAndImportJson(text);
    } catch {
      setImportMessage({
        type: 'err',
        text: `Belum bisa mengambil ${domain}/links.json (belum diunggah atau dibatasi CORS). Gunakan tombol Unggah File links.json.`,
      });
    } finally {
      setIsFetchingRemote(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">
              Ekspor Statis Terpusat (0 Kuota Firestore)
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Seluruh domain (<span className="font-mono text-slate-800">newscdn.github.io</span>,{' '}
              <span className="font-mono text-slate-800">cdnnews.github.io</span>,{' '}
              <span className="font-mono text-slate-800">cdnbaru.github.io</span>) membaca 1 file{' '}
              <span className="font-mono text-slate-800">links.json</span> terpusat berisi{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {activeLinks.length}
              </span>{' '}
              short link aktif — tanpa batas kuota baca Firestore untuk pengunjung maupun bot.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Pilih domain untuk ekspor"
              value={selectedDomainFilter}
              onChange={(e) => setSelectedDomainFilter(e.target.value)}
              className="h-10 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-orange-600"
            >
              <option value="all">Semua Domain (links.json Terpusat)</option>
              {domainOptions.map((d) => (
                <option key={d} value={d}>
                  {d.replace(/^https?:\/\//, '')}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleDownloadCentralLinksJson}
              className="h-10 inline-flex items-center gap-2 px-4 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Unduh links.json</span>
            </button>

            {selectedDomainFilter !== 'all' &&
              selectedDomainFilter !== 'https://newscdn.github.io' && (
                <button
                  type="button"
                  onClick={handleDownloadTemplateOnly}
                  disabled={isZipping}
                  title="Hanya berisi 404.html, index.html, dan .nojekyll tanpa dashboard"
                  className="h-10 inline-flex items-center gap-2 px-4 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Template Ringan (3 File)</span>
                </button>
              )}

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isZipping}
              className="h-10 inline-flex items-center gap-2 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="w-4 h-4" />
              <span>{isZipping ? 'Menyiapkan ZIP...' : 'Unduh Paket ZIP'}</span>
            </button>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs text-slate-600">
          <div>
            <div className="font-semibold text-slate-900 mb-1">1. Pasang Template 1 Kali</div>
            <p>
              Untuk <span className="font-mono">cdnnews.github.io</span> & <span className="font-mono">cdnbaru.github.io</span>, unggah 3 file template ke repo masing-masing.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 mb-1">2. Unduh links.json</div>
            <p>
              Klik <strong>Unduh links.json</strong> setiap selesai menambah atau mengedit short link di dashboard.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 mb-1">3. Upload ke 1 Repo Saja</div>
            <p>
              Unggah & timpa <span className="font-mono">links.json</span> ke root repository <span className="font-mono text-slate-800">newscdn/newscdn.github.io</span>.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 mb-1">4. Aktif Tanpa Kuota</div>
            <p>
              Dalam ±1 menit seluruh domain langsung redirect cepat tanpa menyentuh kuota Firestore.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Sinkronisasi & Import Database links.json
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sudah punya file <span className="font-mono">links.json</span> di repository Anda? Impor kembali ke sini untuk mengedit tanpa mulai dari nol.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah File links.json</span>
            </button>
            <button
              type="button"
              onClick={handleFetchFromDomain}
              disabled={isFetchingRemote}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetchingRemote ? 'animate-spin' : ''}`} />
              <span>Ambil dari {domainHost}</span>
            </button>
          </div>
        </div>

        {importMessage && (
          <div
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-medium ${
              importMessage.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {importMessage.type === 'ok' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{importMessage.text}</span>
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedTab('404')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                selectedTab === '404'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              404.html (Router Utama)
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('links')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                selectedTab === 'links'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              links.json (Data Link)
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('index')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                selectedTab === 'index'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              index.html (Beranda)
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('slug')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                selectedTab === 'slug'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Halaman Statis Per Slug
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedTab === 'slug' && activeLinks.length > 0 && (
              <select
                aria-label="Pilih slug untuk melihat HTML statis"
                value={selectedLink?.id || ''}
                onChange={(e) => setSelectedSlugId(e.target.value)}
                className="h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-800"
              >
                {activeLinks.map((item) => (
                  <option key={item.id} value={item.id}>
                    /{getFullSlugPath(scopedSettings, item.slug)}/index.html
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedCode ? 'Kode Tersalin' : 'Salin Kode'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSingleFile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh File Ini</span>
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs text-slate-600 font-mono">
          <FileCode2 className="w-3.5 h-3.5 text-slate-400" />
          <span>{currentFileName}</span>
        </div>

        <pre className="p-4 sm:p-5 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed overflow-x-auto max-h-[420px]">
          <code>{currentCode}</code>
        </pre>
      </section>
    </div>
  );
}
