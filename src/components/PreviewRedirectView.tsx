import { ArrowRight, ExternalLink, Play, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';
import { buildShortUrl, getLinkDomain, platformLabel } from '../utils/urlHelpers';

interface PreviewRedirectViewProps {
  links: ShortLinkItem[];
  settings: DomainSettings;
  selectedLinkId: string | null;
  onSelectLink: (id: string) => void;
}

export function PreviewRedirectView({
  links,
  settings,
  selectedLinkId,
  onSelectLink,
}: PreviewRedirectViewProps) {
  const currentLink =
    links.find((l) => l.id === selectedLinkId) ?? links[0] ?? null;

  const [simState, setSimState] = useState<'idle' | 'counting' | 'ready'>('idle');
  const [countdown, setCountdown] = useState<number>(0);

  useEffect(() => {
    setSimState('idle');
    setCountdown(0);
  }, [currentLink?.id]);

  useEffect(() => {
    if (simState !== 'counting') return;
    if (countdown <= 0) {
      setSimState('ready');
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [simState, countdown]);

  if (!currentLink) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-sm font-medium text-slate-900">Belum ada short link untuk diuji</p>
        <p className="text-xs text-slate-500 mt-1">
          Buat minimal satu short link di tab Daftar Short Link untuk melihat simulasi redirect dan preview WhatsApp.
        </p>
      </section>
    );
  }

  const activeDomain = getLinkDomain(currentLink, settings);
  const shortUrl = buildShortUrl(settings, currentLink.slug, undefined, activeDomain);
  const domainHost = activeDomain.replace(/^https?:\/\//, '');

  const startSimulation = () => {
    const delay = Math.max(0, currentLink.delaySeconds);
    if (delay === 0) {
      setCountdown(0);
      setSimState('ready');
    } else {
      setCountdown(delay);
      setSimState('counting');
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Simulasi Redirect & Preview Share Sosial
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Uji alur pengalihan dari <span className="font-mono">{domainHost}</span> ke halaman tujuan sebelum mengunggah file ke GitHub Pages.
            </p>
          </div>

          <select
            aria-label="Pilih short link untuk diuji"
            value={currentLink.id}
            onChange={(e) => onSelectLink(e.target.value)}
            className="h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 max-w-xs"
          >
            {links.map((item) => (
              <option key={item.id} value={item.id}>
                {getLinkDomain(item, settings).replace(/^https?:\/\//, '')}/{item.slug} — {item.title}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <div className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between bg-slate-50/50">
            <div>
              <div className="text-xs font-semibold text-slate-500 mb-3">
                1. Alur Pengalihan (Redirect Flow)
              </div>

              <div className="space-y-3 text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500 mb-1">Sumber Short Link</div>
                  <div className="font-mono text-sm font-semibold text-orange-700 break-all">
                    {shortUrl}
                  </div>
                </div>

                <div className="flex items-center justify-center text-slate-400">
                  <ArrowRight className="w-4 h-4 rotate-90 sm:rotate-0" />
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-slate-500 mb-1">
                    URL Tujuan ({platformLabel(currentLink.platform)})
                  </div>
                  <div className="font-mono text-xs text-slate-800 break-all">
                    {currentLink.targetUrl}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                <span>
                  Status:{' '}
                  <strong className={currentLink.active ? 'text-emerald-700' : 'text-slate-700'}>
                    {currentLink.active ? 'Aktif' : 'Nonaktif'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Jeda: {currentLink.delaySeconds === 0 ? '0 detik (Instan)' : `${currentLink.delaySeconds} detik`}
                </span>
                <span aria-hidden="true">·</span>
                <span>Metode: HTTP 200 + 404.html Fallback</span>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200">
              {simState === 'idle' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={startSimulation}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Jalankan Simulasi Redirect</span>
                  </button>
                  <a
                    href={currentLink.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka URL Tujuan Langsung</span>
                  </a>
                </div>
              )}

              {simState === 'counting' && (
                <div className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
                  <span className="text-xs font-medium text-slate-800 tabular-nums">
                    Mengalihkan otomatis dalam {countdown} detik...
                  </span>
                  <button
                    type="button"
                    onClick={() => setSimState('idle')}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Batalkan
                  </button>
                </div>
              )}

              {simState === 'ready' && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 space-y-2.5">
                  <p className="text-xs font-medium text-emerald-900">
                    Simulasi selesai. Pada GitHub Pages, pengunjung langsung diteruskan ke URL tujuan di bawah ini:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={currentLink.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Kunjungi Halaman Tujuan</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setSimState('idle')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Ulangi</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between bg-white">
            <div>
              <div className="text-xs font-semibold text-slate-500 mb-3">
                2. Preview Tampilan saat Dibagikan ke WhatsApp / Telegram
              </div>

              <div className="bg-slate-100 rounded-xl p-4">
                <div className="bg-white border border-slate-200 rounded-lg p-3 max-w-md shadow-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 mb-2">
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {domainHost}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-1 line-clamp-2">
                      {currentLink.title || currentLink.slug}
                    </div>
                    <div className="text-xs text-slate-600 mt-1 line-clamp-2">
                      {currentLink.description ||
                        `Tautan resmi dari ${settings.brandName || 'NewsCDN'}`}
                    </div>
                  </div>
                  <div className="font-mono text-xs text-blue-700 underline break-all">
                    {shortUrl}
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-4">
              Preview di atas aktif otomatis jika Anda mengunggah folder statis{' '}
              <span className="font-mono text-slate-700">/{currentLink.slug}/index.html</span>{' '}
              yang disertakan di dalam paket ZIP Ekspor GitHub Pages.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
