import { Check, Lock, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import { DomainSettings, RedirectMode } from '../types/shortlink';
import { sanitizeDomain, sanitizeSlug } from '../utils/urlHelpers';

interface SettingsViewProps {
  settings: DomainSettings;
  userEmail: string;
  onSaveSettings: (next: DomainSettings) => Promise<void> | void;
  onResetSampleData: () => Promise<void> | void;
  onLogout: () => void;
}

export function SettingsView({
  settings,
  userEmail,
  onSaveSettings,
  onResetSampleData,
  onLogout,
}: SettingsViewProps) {
  const [baseDomain, setBaseDomain] = useState(settings.baseDomain);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        baseDomain: sanitizeDomain(baseDomain),
        pathPrefix: sanitizeSlug(pathPrefix),
        preferredMode,
        brandName: brandName.trim() || 'NewsCDN',
        rootFallbackUrl: rootFallbackUrl.trim(),
        defaultDelaySeconds: Number(defaultDelaySeconds) || 0,
        defaultSlugSuffix: defaultSlugSuffix.trim(),
        showPublicDirectoryOnRoot,
      });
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
        <div className="pb-4 mb-5 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Pengaturan Domain & Struktur URL
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur domain sumber short link dan format pengalihan untuk repository GitHub Pages Anda.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="base-domain-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Domain Utama GitHub Pages
              </label>
              <input
                id="base-domain-input"
                type="text"
                value={baseDomain}
                onChange={(e) => setBaseDomain(e.target.value)}
                placeholder="https://newscdn.github.io"
                className="w-full h-10 px-3 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
              />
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
