import {
  Check,
  Cloud,
  Copy,
  Download,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { DomainSettings, RedirectMode } from '../types/shortlink';
import { WorkerStatsResult, WorkerSyncResult, normalizeWorkerUrl } from '../utils/cloudflareSync';
import { CLOUDFLARE_WORKER_SOURCE } from '../utils/cloudflareWorkerTemplate';
import { exportRedirectTemplateZip } from '../utils/githubPagesGenerator';
import { normalizeDomainList, sanitizeDomain, sanitizeSlug } from '../utils/urlHelpers';

interface SettingsViewProps {
  settings: DomainSettings;
  userEmail: string;
  workerUrl: string;
  totalLinks: number;
  onSaveWorkerUrl: (nextUrl: string) => void;
  onTestWorker: (targetUrl: string) => Promise<WorkerStatsResult>;
  onSyncAllToD1: (targetUrl: string) => Promise<WorkerSyncResult>;
  onSaveSettings: (next: DomainSettings) => Promise<void> | void;
  onResetSampleData: () => Promise<void> | void;
  onLogout: () => void;
}

export function SettingsView({
  settings,
  userEmail,
  workerUrl,
  totalLinks,
  onSaveWorkerUrl,
  onTestWorker,
  onSyncAllToD1,
  onSaveSettings,
  onResetSampleData,
  onLogout,
}: SettingsViewProps) {
  const [workerInput, setWorkerInput] = useState(workerUrl);
  const [workerTesting, setWorkerTesting] = useState(false);
  const [workerSyncing, setWorkerSyncing] = useState(false);
  const [workerCopied, setWorkerCopied] = useState(false);
  const [workerStatus, setWorkerStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [baseDomain, setBaseDomain] = useState(settings.baseDomain);
  const [domains, setDomains] = useState<string[]>(() =>
    normalizeDomainList(settings.domains, settings.baseDomain)
  );
  const [newDomainInput, setNewDomainInput] = useState('');
  const [domainError, setDomainError] = useState('');

  const [pathPrefix, setPathPrefix] = useState(settings.pathPrefix);
  const [preferredMode, setPreferredMode] = useState<RedirectMode>(settings.preferredMode);
  const [brandName, setBrandName] = useState(settings.brandName);
  const [rootFallbackUrl, setRootFallbackUrl] = useState(settings.rootFallbackUrl);
  const [defaultDelaySeconds, setDefaultDelaySeconds] = useState(settings.defaultDelaySeconds);
  const [defaultSlugSuffix, setDefaultSlugSuffix] = useState(settings.defaultSlugSuffix || '');
  const [showPublicDirectoryOnRoot, setShowPublicDirectoryOnRoot] = useState(
    settings.showPublicDirectoryOnRoot
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setWorkerInput(workerUrl);
  }, [workerUrl]);

  useEffect(() => {
    setBaseDomain(settings.baseDomain);
    setDomains(normalizeDomainList(settings.domains, settings.baseDomain));
    setPathPrefix(settings.pathPrefix);
    setPreferredMode(settings.preferredMode);
    setBrandName(settings.brandName);
    setRootFallbackUrl(settings.rootFallbackUrl);
    setDefaultDelaySeconds(settings.defaultDelaySeconds);
    setDefaultSlugSuffix(settings.defaultSlugSuffix || '');
    setShowPublicDirectoryOnRoot(settings.showPublicDirectoryOnRoot);
  }, [settings]);

  const handleCopyWorkerCode = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_SOURCE);
      setWorkerCopied(true);
      setTimeout(() => setWorkerCopied(false), 1800);
    } catch {
      setWorkerStatus({
        type: 'err',
        text: 'Clipboard diblokir browser. Gunakan tombol Unduh worker.js.',
      });
    }
  };

  const handleDownloadWorkerFile = () => {
    const blob = new Blob([CLOUDFLARE_WORKER_SOURCE], {
      type: 'application/javascript;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'worker.js';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAndTestWorker = async () => {
    const trimmed = workerInput.trim();
    if (!trimmed) {
      onSaveWorkerUrl('');
      setWorkerStatus({
        type: 'ok',
        text: 'URL Cloudflare Worker dikosongkan. Sistem kembali memakai mode statis links.json.',
      });
      return;
    }

    const normalized = normalizeWorkerUrl(trimmed);
    if (!normalized) {
      setWorkerStatus({
        type: 'err',
        text: 'Format URL tidak valid. Contoh: https://newscdn-redirect.namaanda.workers.dev',
      });
      return;
    }

    setWorkerTesting(true);
    setWorkerStatus(null);
    try {
      onSaveWorkerUrl(normalized);
      setWorkerInput(normalized);
      const res = await onTestWorker(normalized);
      if (res.ok) {
        setWorkerStatus({
          type: 'ok',
          text: `Terhubung ke Cloudflare Workers + D1 (${res.active ?? 0} link aktif dari ${res.total ?? 0} total). Auto-sync otomatis aktif!`,
        });
      } else {
        setWorkerStatus({
          type: 'err',
          text: res.error || 'Gagal menghubungkan ke Cloudflare Worker.',
        });
      }
    } finally {
      setWorkerTesting(false);
    }
  };

  const handleSyncAll = async () => {
    const normalized = normalizeWorkerUrl(workerInput || workerUrl);
    if (!normalized) {
      setWorkerStatus({
        type: 'err',
        text: 'Simpan URL Cloudflare Worker yang valid terlebih dahulu.',
      });
      return;
    }

    setWorkerSyncing(true);
    setWorkerStatus(null);
    try {
      onSaveWorkerUrl(normalized);
      const res = await onSyncAllToD1(normalized);
      if (res.ok) {
        setWorkerStatus({
          type: 'ok',
          text: `Berhasil menyinkronkan ${res.saved ?? 0} short link ke Cloudflare D1. Semua domain langsung aktif!`,
        });
      } else {
        setWorkerStatus({
          type: 'err',
          text: res.error || 'Gagal menyinkronkan data ke Cloudflare D1.',
        });
      }
    } finally {
      setWorkerSyncing(false);
    }
  };

  const buildCurrentSettingsPayload = (
    nextBaseDomain = baseDomain,
    nextDomains = domains
  ): DomainSettings => {
    const cleanBase = sanitizeDomain(nextBaseDomain);
    return {
      baseDomain: cleanBase,
      domains: normalizeDomainList(nextDomains, cleanBase),
      pathPrefix: sanitizeSlug(pathPrefix),
      preferredMode,
      brandName: brandName.trim() || 'NewsCDN',
      rootFallbackUrl: rootFallbackUrl.trim(),
      defaultDelaySeconds: Number(defaultDelaySeconds) || 0,
      defaultSlugSuffix: defaultSlugSuffix.trim(),
      showPublicDirectoryOnRoot,
    };
  };

  const handleAddDomain = async () => {
    setDomainError('');
    const raw = newDomainInput.trim();
    if (!raw) {
      setDomainError('Masukkan nama domain github.io atau custom domain.');
      return;
    }
    const clean = sanitizeDomain(raw);
    try {
      const parsed = new URL(clean);
      if (!parsed.hostname.includes('.')) {
        setDomainError('Format domain tidak valid (contoh: akun2.github.io).');
        return;
      }
    } catch {
      setDomainError('Format domain tidak valid (contoh: akun2.github.io).');
      return;
    }

    if (domains.includes(clean)) {
      setDomainError('Domain tersebut sudah ada di daftar.');
      return;
    }
    if (domains.length >= 25) {
      setDomainError('Maksimal 25 domain dapat disimpan.');
      return;
    }

    const nextDomains = [...domains, clean];
    setDomains(nextDomains);
    setNewDomainInput('');
    await onSaveSettings(buildCurrentSettingsPayload(baseDomain, nextDomains));
  };

  const handleSetDefaultDomain = async (targetDomain: string) => {
    setDomainError('');
    setBaseDomain(targetDomain);
    await onSaveSettings(buildCurrentSettingsPayload(targetDomain, domains));
  };

  const handleRemoveDomain = async (targetDomain: string) => {
    if (domains.length <= 1) return;
    setDomainError('');
    const remaining = domains.filter((d) => d !== targetDomain);
    const nextBase = baseDomain === targetDomain ? remaining[0] : baseDomain;
    setDomains(remaining);
    setBaseDomain(nextBase);
    await onSaveSettings(buildCurrentSettingsPayload(nextBase, remaining));
  };

  const [downloadingDomain, setDownloadingDomain] = useState<string | null>(null);

  const handleDownloadTemplate = async (targetDomain: string) => {
    setDownloadingDomain(targetDomain);
    try {
      const blob = await exportRedirectTemplateZip(
        targetDomain,
        buildCurrentSettingsPayload(baseDomain, domains),
        { workerUrl }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const host = targetDomain.replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]/gi, '-');
      a.href = url;
      a.download = `${host}-template-redirect.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingDomain(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(buildCurrentSettingsPayload());
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const previewCleanDomain = sanitizeDomain(baseDomain);
  const previewCleanPrefix = sanitizeSlug(pathPrefix);
  const sampleSuffix = defaultSlugSuffix.trim();
  const sampleSlug = previewCleanPrefix
    ? `${previewCleanPrefix}/pjxgbq${sampleSuffix}`
    : `pjxgbq${sampleSuffix}`;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl">
        <div className="pb-4 mb-5 border-b border-slate-100 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Cloud className="w-4 h-4 text-orange-600" />
              <span>Koneksi Cloudflare Workers + D1 (Otomatis & Gratis)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Cocok untuk 100+ short link baru per hari. Begitu disimpan, setiap link baru langsung aktif dalam &lt; 1 detik di semua domain tanpa upload ulang <span className="font-mono">links.json</span> dan 0 kuota Firestore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWorkerCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              {workerCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{workerCopied ? 'Kode Tersalin' : 'Salin worker.js'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadWorkerFile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh worker.js</span>
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="cf-worker-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              URL Cloudflare Worker Anda
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="cf-worker-url"
                type="url"
                value={workerInput}
                onChange={(e) => {
                  setWorkerInput(e.target.value);
                  setWorkerStatus(null);
                }}
                placeholder="https://newscdn-redirect.namaanda.workers.dev"
                className="flex-1 h-10 px-3 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
              />
              <button
                type="button"
                onClick={handleSaveAndTestWorker}
                disabled={workerTesting}
                className="h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{workerTesting ? 'Menguji...' : 'Simpan & Tes'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={workerSyncing || !normalizeWorkerUrl(workerInput || workerUrl)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${workerSyncing ? 'animate-spin' : ''}`} />
              <span>
                {workerSyncing
                  ? 'Menyinkronkan...'
                  : `Sinkronkan Semua (${totalLinks} Link) ke D1`}
              </span>
            </button>
            <span className="text-[11px] text-slate-500">
              Terautentikasi otomatis dengan sesi Google pemilik (tanpa API key).
            </span>
          </div>

          {workerStatus && (
            <div
              role="status"
              className={`px-3.5 py-2.5 rounded-lg text-xs font-medium ${
                workerStatus.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {workerStatus.text}
            </div>
          )}

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1.5 leading-relaxed">
            <div className="font-semibold text-slate-800">Checklist Cepat di Cloudflare Dashboard:</div>
            <p>
              1. Buat <strong>D1 SQL database</strong> baru (misal: <span className="font-mono">newscdn-links</span>).
            </p>
            <p>
              2. Buat <strong>Worker</strong> baru → klik <strong>Edit code</strong> → tempel isi <span className="font-mono">worker.js</span> → klik <strong>Deploy</strong>.
            </p>
            <p>
              3. Di <strong>Settings → Bindings</strong> Worker, tambahkan D1 dengan nama variabel wajib <span className="font-mono font-semibold text-slate-900">DB</span>.
            </p>
            <p>
              4. Jika memakai dashboard di luar <span className="font-mono">https://newscdn.github.io</span>, tambahkan origin dashboard tersebut ke variabel <span className="font-mono font-semibold text-slate-900">EXTRA_ALLOWED_ORIGINS</span>.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl">
        <div className="pb-4 mb-5 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Daftar Domain Short Link (github.io / Custom Domain)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tambahkan beberapa domain GitHub Pages (misalnya <span className="font-mono">akun2.github.io</span>) agar Anda bisa memilih domain mana yang digunakan setiap kali membuat short link.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              aria-label="Tambah domain github.io baru"
              value={newDomainInput}
              onChange={(e) => {
                setNewDomainInput(e.target.value);
                setDomainError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddDomain();
                }
              }}
              placeholder="Contoh: akun2.github.io atau https://cdnbaru.github.io"
              className="flex-1 h-10 px-3 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
            />
            <button
              type="button"
              onClick={handleAddDomain}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Domain</span>
            </button>
          </div>

          {domainError && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {domainError}
            </p>
          )}

          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
            {domains.map((domainItem) => {
              const isDefault = sanitizeDomain(baseDomain) === domainItem;
              return (
                <div
                  key={domainItem}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Globe className={`w-4 h-4 shrink-0 ${isDefault ? 'text-orange-600' : 'text-slate-400'}`} />
                    <span className="font-mono font-medium text-slate-900 truncate">
                      {domainItem}
                    </span>
                    {domainItem === 'https://newscdn.github.io' && (
                      <span className="text-[11px] font-medium text-slate-500">
                        · Dashboard Utama
                      </span>
                    )}
                    {isDefault && (
                      <span className="text-[11px] font-semibold text-orange-700">
                        · Default
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate(domainItem)}
                      disabled={downloadingDomain === domainItem}
                      title="Unduh template redirect ringan (3 file, sudah tertanam URL Worker jika diisi)"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-orange-800 bg-orange-50 border border-orange-200 rounded-md hover:bg-orange-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      <span>
                        {downloadingDomain === domainItem ? 'Menyiapkan...' : 'Unduh Template'}
                      </span>
                    </button>
                    {!isDefault && (
                      <button
                        type="button"
                        onClick={() => handleSetDefaultDomain(domainItem)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
                      >
                        Jadikan Default
                      </button>
                    )}
                    {domains.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDomain(domainItem)}
                        aria-label={`Hapus domain ${domainItem}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {workerUrl
              ? 'Setelah URL Cloudflare Worker disimpan di atas, klik Unduh Template pada setiap domain lalu unggah 3 file (404.html, index.html, .nojekyll) ke repo masing-masing 1 kali saja. Semua link baru otomatis aktif instan (< 1 detik) tanpa upload ulang.'
              : 'Domain tambahan seperti cdnnews.github.io atau cdnbaru.github.io cukup diunggah 1 kali template 3 file (404.html, index.html, .nojekyll) lewat tombol Unduh Template.'}
          </p>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl">
        <div className="pb-4 mb-5 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Pengaturan Domain & Struktur URL
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur domain default, prefix path, dan format pengalihan untuk repository GitHub Pages Anda.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="base-domain-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Domain Default
              </label>
              <select
                id="base-domain-select"
                value={sanitizeDomain(baseDomain)}
                onChange={(e) => setBaseDomain(e.target.value)}
                className="w-full h-10 px-3 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
              >
                {domains.map((d) => (
                  <option key={d} value={d}>
                    {d.replace(/^https?:\/\//, '')}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="path-prefix-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Prefix Path (Opsional, kosongkan untuk root)
              </label>
              <input
                id="path-prefix-input"
                type="text"
                value={pathPrefix}
                onChange={(e) => setPathPrefix(e.target.value)}
                placeholder="Kosong, atau isi go / s / link"
                className="w-full h-10 px-3 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
              />
              <p className="text-[11px] font-mono text-slate-500 mt-1">
                Contoh: {previewCleanDomain}/{sampleSlug}
              </p>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-2">
              Format Short Link Utama
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setPreferredMode('folder-200')}
                className={`p-3 text-left border rounded-lg transition-colors ${
                  preferredMode === 'folder-200'
                    ? 'border-orange-600 bg-orange-50/60'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Static Folder (HTTP 200)</div>
                <div className="font-mono text-[11px] text-slate-600 mt-1 truncate">
                  /{sampleSlug}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreferredMode('404-router')}
                className={`p-3 text-left border rounded-lg transition-colors ${
                  preferredMode === '404-router'
                    ? 'border-orange-600 bg-orange-50/60'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Router 404.html</div>
                <div className="font-mono text-[11px] text-slate-600 mt-1 truncate">
                  /{sampleSlug}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreferredMode('query-param')}
                className={`p-3 text-left border rounded-lg transition-colors ${
                  preferredMode === 'query-param'
                    ? 'border-orange-600 bg-orange-50/60'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">Query Parameter</div>
                <div className="font-mono text-[11px] text-slate-600 mt-1 truncate">
                  /?go={sampleSlug}
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="brand-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Brand pada Halaman Redirect
              </label>
              <input
                id="brand-name-input"
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="NewsCDN"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
              />
            </div>

            <div>
              <label htmlFor="default-suffix-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Akhiran Slug Default
              </label>
              <select
                id="default-suffix-select"
                value={defaultSlugSuffix}
                onChange={(e) => setDefaultSlugSuffix(e.target.value)}
                className="w-full h-10 px-3 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
              >
                <option value="">Tanpa akhiran</option>
                <option value=".mp4">.mp4</option>
                <option value=".html">.html</option>
                <option value=".jpg">.jpg</option>
                <option value=".png">.png</option>
                <option value=".pdf">.pdf</option>
              </select>
            </div>

            <div>
              <label htmlFor="default-delay-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Jeda Redirect Default
              </label>
              <select
                id="default-delay-select"
                value={defaultDelaySeconds}
                onChange={(e) => setDefaultDelaySeconds(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
              >
                <option value={0}>0 detik (Langsung alihkan)</option>
                <option value={1}>1 detik</option>
                <option value={2}>2 detik</option>
                <option value={3}>3 detik</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="root-fallback-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              URL Redirect Otomatis Jika Slug Asal-asalan / Tidak Ditemukan (Adsterra / Fallback)
            </label>
            <input
              id="root-fallback-input"
              type="url"
              value={rootFallbackUrl}
              onChange={(e) => setRootFallbackUrl(e.target.value)}
              placeholder="https://asiafilm.org/4/8796685a7ba81bc75caa1606d8681caf"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Jika pengunjung mencoba slug acak atau tautan yang tidak terdaftar, mereka langsung dialihkan ke URL ini.
            </p>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showPublicDirectoryOnRoot}
              onChange={(e) => setShowPublicDirectoryOnRoot(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
            />
            <span className="text-xs text-slate-700">
              Tampilkan daftar semua tautan aktif saat ekspor paket ZIP{' '}
              <span className="font-mono">{previewCleanDomain}/</span> (nonaktifkan jika ingin daftar short link tetap privat).
            </span>
          </label>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onResetSampleData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Pulihkan Contoh Awal</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Menyimpan...' : saved ? 'Pengaturan Disimpan' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl">
        <div className="pb-4 mb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Keamanan Akses Pemilik (Google Login)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Akses dashboard dan database Firestore dikunci khusus hanya untuk akun pemilik terverifikasi.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci & Keluar</span>
          </button>
        </div>

        <div className="flex items-start gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div>
              Akun pemilik aktif:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {userEmail}
              </span>
            </div>
            <p className="text-slate-500 leading-relaxed">
              Pengunjung lain yang membuka <span className="font-mono">{previewCleanDomain}/</span> tidak dapat melihat atau mengubah daftar tautan Anda, namun tautan pendek aktif seperti{' '}
              <span className="font-mono">{previewCleanDomain}/{sampleSlug}</span> tetap langsung mengalihkan pengunjung ke URL tujuan.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
