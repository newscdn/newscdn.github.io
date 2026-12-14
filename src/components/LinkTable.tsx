import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  PauseCircle,
  QrCode,
  Search,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DomainSettings, PlatformType, ShortLinkItem } from '../types/shortlink';
import {
  buildShortUrl,
  formatIndonesianDate,
  getLinkDomain,
  normalizeDomainList,
  platformLabel,
} from '../utils/urlHelpers';

interface LinkTableProps {
  links: ShortLinkItem[];
  settings: DomainSettings;
  onEdit: (link: ShortLinkItem) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string) => void;
  onOpenQr: (link: ShortLinkItem) => void;
  onTestRedirect: (link: ShortLinkItem) => void;
}

type PlatformFilter = 'all' | PlatformType;
type StatusFilter = 'all' | 'active' | 'inactive';

const PLATFORM_TABS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'custom', label: 'Website / Umum' },
  { id: 'shopee', label: 'Shopee' },
  { id: 'tokopedia', label: 'Tokopedia' },
  { id: 'tiktok', label: 'TikTok' },
];

export function LinkTable({
  links,
  settings,
  onEdit,
  onDelete,
  onToggleActive,
  onOpenQr,
  onTestRedirect,
}: LinkTableProps) {
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const domainOptions = useMemo(
    () => normalizeDomainList(settings.domains, settings.baseDomain),
    [settings.domains, settings.baseDomain]
  );

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return links.filter((item) => {
      if (platformFilter === 'custom') {
        if (item.platform === 'shopee' || item.platform === 'tokopedia' || item.platform === 'tiktok') {
          return false;
        }
      } else if (platformFilter !== 'all' && item.platform !== platformFilter) {
        return false;
      }

      if (domainFilter !== 'all' && getLinkDomain(item, settings) !== domainFilter) {
        return false;
      }

      if (statusFilter === 'active' && !item.active) return false;
      if (statusFilter === 'inactive' && item.active) return false;

      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.targetUrl.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        getLinkDomain(item, settings).toLowerCase().includes(q)
      );
    });
  }, [links, search, platformFilter, domainFilter, statusFilter, settings]);

  const handleCopy = async (item: ShortLinkItem) => {
    const shortUrl = buildShortUrl(settings, item.slug, undefined, item.linkDomain);
    try {
      await navigator.clipboard.writeText(shortUrl);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1800);
    } catch {
      // Abaikan jika clipboard diblokir
    }
  };

  const handleCopyAllVisible = async () => {
    if (filteredLinks.length === 0) return;
    const allShortUrls = filteredLinks
      .map((item) => buildShortUrl(settings, item.slug, undefined, item.linkDomain))
      .join('\n');
    try {
      await navigator.clipboard.writeText(allShortUrls);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Abaikan jika clipboard diblokir
    }
  };

  return (
    <section aria-label="Daftar short link tersimpan" className="bg-white border border-slate-200 rounded-xl">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {PLATFORM_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPlatformFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                platformFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari slug, judul, atau URL..."
              aria-label="Cari short link"
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
            />
          </div>

          <select
            aria-label="Filter domain short link"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="h-9 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-orange-600"
          >
            <option value="all">Semua Domain</option>
            {domainOptions.map((d) => (
              <option key={d} value={d}>
                {d.replace(/^https?:\/\//, '')}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter status tautan"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-orange-600"
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>

          {filteredLinks.length > 0 && (
            <button
              type="button"
              onClick={handleCopyAllVisible}
              className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copiedAll ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Semua Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Salin Semua ({filteredLinks.length})</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {filteredLinks.length === 0 ? (
        <div className="py-14 px-6 text-center">
          <p className="text-sm font-medium text-slate-900">
            {links.length === 0
              ? 'Belum ada short link yang dibuat'
              : 'Tidak ada short link yang cocok dengan pencarian'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {links.length === 0
              ? 'Masukkan URL website atau tautan tujuan pada formulir di atas untuk membuat short link pertama Anda.'
              : 'Coba ubah kata kunci pencarian atau pilih tab filter tujuan lain.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {filteredLinks.map((item) => {
            const shortUrl = buildShortUrl(settings, item.slug, undefined, item.linkDomain);
            const shortDisplay = shortUrl.replace(/^https?:\/\//, '');
            const isCopied = copiedId === item.id;

            return (
              <div
                key={item.id}
                className="px-4 sm:px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      className="font-mono text-sm font-semibold text-orange-700 hover:text-orange-800 hover:underline text-left truncate max-w-full"
                      title="Klik untuk menyalin short link"
                    >
                      {shortDisplay}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-700">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                    <span className="truncate font-mono">{item.targetUrl}</span>
                    <a
                      href={item.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Buka URL tujuan asli"
                      className="text-slate-400 hover:text-slate-700 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 pt-0.5">
                    <span>{platformLabel(item.platform)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {item.delaySeconds === 0 ? 'Redirect langsung' : `Jeda ${item.delaySeconds} detik`}
                    </span>
                    {item.shopeeSubId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">sub_id: {item.shopeeSubId}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatIndonesianDate(item.createdAt)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleActive(item.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      item.active
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {item.active ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <PauseCircle className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span>{item.active ? 'Aktif' : 'Nonaktif'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onTestRedirect(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    <span>Uji</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenQr(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-3.5 h-3.5 text-slate-500" />
                    <span>QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    aria-label={`Edit ${item.slug}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label={`Hapus ${item.slug}`}
                    className="inline-flex items-center justify-center p-1.5 min-w-[34px] min-h-[34px] text-slate-500 bg-white border border-slate-200 rounded-lg hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
