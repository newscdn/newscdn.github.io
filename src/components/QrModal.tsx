import { Check, Copy, Download, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';
import { buildShortUrl } from '../utils/urlHelpers';

interface QrModalProps {
  link: ShortLinkItem | null;
  settings: DomainSettings;
  onClose: () => void;
}

export function QrModal({ link, settings, onClose }: QrModalProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [pngDataUrl, setPngDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shortUrl = link ? buildShortUrl(settings, link.slug, undefined, link.linkDomain) : '';

  useEffect(() => {
    if (!link || !shortUrl) return;
    let active = true;

    Promise.all([
      QRCode.toString(shortUrl, {
        type: 'svg',
        margin: 2,
        width: 240,
        color: { dark: '#0f172a', light: '#ffffff' },
      }),
      QRCode.toDataURL(shortUrl, {
        margin: 2,
        width: 600,
        color: { dark: '#0f172a', light: '#ffffff' },
      }),
    ])
      .then(([svg, png]) => {
        if (!active) return;
        setSvgMarkup(svg);
        setPngDataUrl(png);
      })
      .catch(() => {
        if (!active) return;
        setSvgMarkup('');
        setPngDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [link, shortUrl]);

  if (!link) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback tidak diperlukan
    }
  };

  const handleDownloadPng = () => {
    if (!pngDataUrl) return;
    const a = document.createElement('a');
    a.href = pngDataUrl;
    a.download = `qr-${link.slug.replace(/\//g, '-')}.png`;
    a.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${link.slug.replace(/\//g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 id="qr-modal-title" className="text-base font-semibold text-slate-900 truncate">
              QR Code Short Link
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">{link.title || link.slug}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal QR"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-6 flex flex-col items-center">
          <div className="w-[220px] h-[220px] border border-slate-200 rounded-lg bg-white p-3 flex items-center justify-center">
            {pngDataUrl ? (
              <img
                src={pngDataUrl}
                alt={`QR Code untuk ${shortUrl}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">Membuat QR Code...</span>
            )}
          </div>

          <div className="w-full mt-4 flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <span className="font-mono text-xs text-slate-700 truncate flex-1">{shortUrl}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={handleDownloadSvg}
            disabled={!svgMarkup}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh SVG</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!pngDataUrl}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
