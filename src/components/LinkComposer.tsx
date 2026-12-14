import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ListPlus,
  Plus,
  Save,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { DomainSettings, PlatformType, ShortLinkItem } from '../types/shortlink';
import {
  applySlugSuffix,
  buildFinalTargetUrl,
  buildShortUrl,
  detectPlatform,
  ensureUniqueSlug,
  extractSlugFromUrl,
  generateRandomSlug,
  getLinkDomain,
  isValidHttpUrl,
  normalizeDomainList,
  normalizeSlugSuffix,
  platformLabel,
  sanitizeDomain,
  sanitizeSlug,
  splitSlugAndSuffix,
} from '../utils/urlHelpers';

export type NewShortLinkPayload = Omit<ShortLinkItem, 'id' | 'createdAt' | 'updatedAt'>;

interface LinkComposerProps {
  settings: DomainSettings;
  existingLinks: ShortLinkItem[];
  editingLink: ShortLinkItem | null;
  onSave: (item: NewShortLinkPayload, editingId?: string) => void;
  onSaveBatch: (items: NewShortLinkPayload[]) => void;
  onAddDomain: (domainUrl: string) => Promise<string | null>;
  onCancelEdit: () => void;
}

type ComposerMode = 'single' | 'multi';
type BatchSlugStrategy = 'from-url' | 'prefix-numbered' | 'random';

interface BatchRow {
  rowId: string;
  baseUrl: string;
  slug: string;
  title: string;
  slugTouched: boolean;
}

const CATEGORIES = [
  'Umum',
  'Website',
  'Artikel',
  'Media / Video',
  'Dokumen',
  'Belanja',
  'Promo',
];

const SUFFIX_PRESETS = [
  { value: '', label: 'Tanpa akhiran' },
  { value: '.mp4', label: '.mp4' },
  { value: '.html', label: '.html' },
  { value: '.jpg', label: '.jpg' },
  { value: '.png', label: '.png' },
  { value: '.pdf', label: '.pdf' },
  { value: 'custom', label: 'Kustom...' },
];

const PRESET_EXT_LIST = ['.mp4', '.html', '.jpg', '.png', '.pdf'];

function createEmptyRows(count = 5): BatchRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    rowId: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    baseUrl: '',
    slug: '',
    title: '',
    slugTouched: false,
  }));
}

export function LinkComposer({
  settings,
  existingLinks,
  editingLink,
  onSave,
  onSaveBatch,
  onAddDomain,
  onCancelEdit,
}: LinkComposerProps) {
  const [mode, setMode] = useState<ComposerMode>('single');

  const domainOptions = useMemo(
    () => normalizeDomainList(settings.domains, settings.baseDomain),
    [settings.domains, settings.baseDomain]
  );

  const [selectedDomain, setSelectedDomain] = useState<string>(() =>
    sanitizeDomain(settings.baseDomain)
  );
  const [addingDomainOpen, setAddingDomainOpen] = useState(false);
  const [newDomainText, setNewDomainText] = useState('');

  const defaultPreset = useMemo(() => {
    const norm = normalizeSlugSuffix(settings.defaultSlugSuffix || '');
    if (!norm) return { preset: '', custom: '' };
    if (PRESET_EXT_LIST.includes(norm)) return { preset: norm, custom: '' };
    return { preset: 'custom', custom: norm };
  }, [settings.defaultSlugSuffix]);

  // State mode satu link
  const [baseUrl, setBaseUrl] = useState('');
  const [slug, setSlug] = useState('');
  const [suffixPreset, setSuffixPreset] = useState<string>(defaultPreset.preset);
  const [customSuffix, setCustomSuffix] = useState<string>(defaultPreset.custom);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Umum');
  const [platform, setPlatform] = useState<PlatformType>('custom');
  const [delaySeconds, setDelaySeconds] = useState<number>(settings.defaultDelaySeconds);
  const [utmSource, setUtmSource] = useState('');
  const [utmMedium, setUtmMedium] = useState('');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [shopeeSubId, setShopeeSubId] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState('');

  // State mode multi link
  const [bulkPasteText, setBulkPasteText] = useState('');
  const [batchRows, setBatchRows] = useState<BatchRow[]>(() => createEmptyRows(5));
  const [batchStrategy, setBatchStrategy] = useState<BatchSlugStrategy>('from-url');
  const [batchPrefix, setBatchPrefix] = useState('link');
  const [batchSuffixPreset, setBatchSuffixPreset] = useState<string>(defaultPreset.preset);
  const [batchCustomSuffix, setBatchCustomSuffix] = useState<string>(defaultPreset.custom);

  // Panel hasil cepat untuk salin setelah submit
  const [recentResults, setRecentResults] = useState<
    Array<{ slug: string; linkDomain: string; title: string; targetUrl: string }>
  >([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!domainOptions.includes(selectedDomain)) {
      setSelectedDomain(sanitizeDomain(settings.baseDomain));
    }
  }, [domainOptions, selectedDomain, settings.baseDomain]);

  const existingSlugs = useMemo(() => {
    const cleanSelected = sanitizeDomain(selectedDomain);
    return existingLinks
      .filter((l) => getLinkDomain(l, settings) === cleanSelected)
      .map((l) => l.slug);
  }, [existingLinks, selectedDomain, settings]);

  useEffect(() => {
    if (editingLink) {
      const split = splitSlugAndSuffix(editingLink.slug, PRESET_EXT_LIST);
      setMode('single');
      setSelectedDomain(getLinkDomain(editingLink, settings));
      setBaseUrl(editingLink.baseUrl);
      setSlug(split.base);
      setSuffixPreset(split.suffixPreset);
      setCustomSuffix(split.customSuffix);
      setTitle(editingLink.title);
      setDescription(editingLink.description);
      setCategory(editingLink.category || 'Umum');
      setPlatform(editingLink.platform);
      setDelaySeconds(editingLink.delaySeconds);
      setUtmSource(editingLink.utmSource);
      setUtmMedium(editingLink.utmMedium);
      setUtmCampaign(editingLink.utmCampaign);
      setShopeeSubId(editingLink.shopeeSubId);
      setShowAdvanced(
        Boolean(
          editingLink.description ||
            editingLink.utmCampaign ||
            editingLink.shopeeSubId ||
            editingLink.delaySeconds > 0
        )
      );
      setError('');
    } else {
      setBaseUrl('');
      setSlug('');
      setSuffixPreset(defaultPreset.preset);
      setCustomSuffix(defaultPreset.custom);
      setTitle('');
      setDescription('');
      setCategory('Umum');
      setPlatform('custom');
      setDelaySeconds(settings.defaultDelaySeconds);
      setUtmSource('');
      setUtmMedium('');
      setUtmCampaign('');
      setShopeeSubId('');
      setError('');
    }
  }, [editingLink, settings, defaultPreset]);

  const activeSingleSuffix =
    suffixPreset === 'custom' ? normalizeSlugSuffix(customSuffix) : suffixPreset;

  const activeBatchSuffix =
    batchSuffixPreset === 'custom'
      ? normalizeSlugSuffix(batchCustomSuffix)
      : batchSuffixPreset;

  const cleanSelectedDomain = sanitizeDomain(selectedDomain);
  const domainHost = cleanSelectedDomain.replace(/^https?:\/\//, '');
  const prefixSegment = sanitizeSlug(settings.pathPrefix);
  const prefixDisplay = prefixSegment ? `${domainHost}/${prefixSegment}/` : `${domainHost}/`;

  const handleQuickAddDomain = async () => {
    setError('');
    const raw = newDomainText.trim();
    if (!raw) {
      setError('Masukkan nama domain github.io yang ingin ditambahkan.');
      return;
    }
    const clean = sanitizeDomain(raw);
    try {
      const parsed = new URL(clean);
      if (!parsed.hostname.includes('.')) {
        setError('Format domain tidak valid (contoh: akun2.github.io).');
        return;
      }
    } catch {
      setError('Format domain tidak valid (contoh: akun2.github.io).');
      return;
    }
    const added = await onAddDomain(clean);
    if (added) {
      setSelectedDomain(added);
      setNewDomainText('');
      setAddingDomainOpen(false);
    }
  };

  const generateBatchSlug = (
    url: string,
    index: number,
    strategy: BatchSlugStrategy,
    prefix: string,
    suffix: string,
    usedSet: Set<string>
  ): string => {
    let candidate = '';
    if (strategy === 'prefix-numbered') {
      const cleanBase = sanitizeSlug(prefix) || 'link';
      candidate = `${cleanBase}-${index + 1}`;
    } else if (strategy === 'random') {
      candidate = generateRandomSlug(6);
    } else {
      candidate = extractSlugFromUrl(url);
    }
    return ensureUniqueSlug(candidate, usedSet, suffix);
  };

  const reapplyStrategyToRows = (
    rows: BatchRow[],
    strategy: BatchSlugStrategy,
    prefix: string,
    suffix: string,
    forceAll = false
  ): BatchRow[] => {
    const used = new Set<string>(existingSlugs);
    if (!forceAll) {
      for (const r of rows) {
        if (r.slugTouched && sanitizeSlug(r.slug)) {
          used.add(sanitizeSlug(r.slug));
        }
      }
    }

    let validIndex = 0;
    return rows.map((row) => {
      const trimmedUrl = row.baseUrl.trim();
      if (!trimmedUrl) {
        return forceAll ? { ...row, slug: '', slugTouched: false } : row;
      }
      if (!forceAll && row.slugTouched && sanitizeSlug(row.slug)) {
        return row;
      }
      const nextSlug = generateBatchSlug(trimmedUrl, validIndex, strategy, prefix, suffix, used);
      validIndex += 1;
      return {
        ...row,
        slug: nextSlug,
        slugTouched: false,
      };
    });
  };

  const handleBaseUrlChange = (val: string) => {
    setBaseUrl(val);
    setError('');
    if (val.trim()) {
      setPlatform(detectPlatform(val));
    }
  };

  const handleRandomSlug = () => {
    let base = generateRandomSlug(6);
    let candidate = applySlugSuffix(base, activeSingleSuffix);
    while (existingSlugs.includes(candidate)) {
      base = generateRandomSlug(6);
      candidate = applySlugSuffix(base, activeSingleSuffix);
    }
    setSlug(base);
    setError('');
  };

  const cleanBaseSlug = sanitizeSlug(slug);
  const fullSingleSlug = cleanBaseSlug
    ? applySlugSuffix(cleanBaseSlug, activeSingleSuffix)
    : '';
  const previewShortUrl = fullSingleSlug
    ? buildShortUrl(settings, fullSingleSlug, undefined, cleanSelectedDomain)
    : `${cleanSelectedDomain}/${prefixSegment ? `${prefixSegment}/` : ''}pjxgbq${activeSingleSuffix}`;

  const computedTargetUrl = isValidHttpUrl(baseUrl)
    ? buildFinalTargetUrl(baseUrl, {
        utmSource,
        utmMedium,
        utmCampaign,
        shopeeSubId,
      })
    : baseUrl.trim();

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = baseUrl.trim();

    if (!isValidHttpUrl(trimmedUrl)) {
      setError('Masukkan URL tujuan yang valid diawali https:// atau http://');
      return;
    }

    const baseOrRandom = cleanBaseSlug || generateRandomSlug(6);
    const finalSlug = applySlugSuffix(baseOrRandom, activeSingleSuffix);
    const normalizedExisting = existingLinks
      .filter(
        (l) =>
          getLinkDomain(l, settings) === cleanSelectedDomain &&
          (!editingLink || l.id !== editingLink.id)
      )
      .map((l) => l.slug);

    if (normalizedExisting.includes(finalSlug)) {
      setError(`Slug "${finalSlug}" sudah digunakan di ${domainHost}. Pilih nama slug lain.`);
      return;
    }

    const finalTarget = buildFinalTargetUrl(trimmedUrl, {
      utmSource,
      utmMedium,
      utmCampaign,
      shopeeSubId,
    });

    const finalTitle = title.trim() || `${platformLabel(platform)} — ${finalSlug}`;

    onSave(
      {
        slug: finalSlug,
        linkDomain: cleanSelectedDomain,
        baseUrl: trimmedUrl,
        targetUrl: finalTarget,
        title: finalTitle,
        description: description.trim(),
        platform,
        category,
        delaySeconds: Number(delaySeconds) || 0,
        active: editingLink ? editingLink.active : true,
        utmSource: utmSource.trim(),
        utmMedium: utmMedium.trim(),
        utmCampaign: utmCampaign.trim(),
        shopeeSubId: shopeeSubId.trim(),
      },
      editingLink?.id
    );

    if (!editingLink) {
      setRecentResults([
        {
          slug: finalSlug,
          linkDomain: cleanSelectedDomain,
          title: finalTitle,
          targetUrl: finalTarget,
        },
      ]);
      setBaseUrl('');
      setSlug('');
      setTitle('');
      setDescription('');
      setUtmCampaign('');
      setShopeeSubId('');
      setError('');
    }
  };

  // Parse baris teks multi-URL (mendukung "url", "url | slug", atau "url | slug | judul")
  const parseLinesToRows = (rawText: string): BatchRow[] => {
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const used = new Set<string>(existingSlugs);
    const parsed: BatchRow[] = [];

    lines.forEach((line, idx) => {
      const parts = line.split(/\s*\|\s*|\t+/).map((p) => p.trim());
      const rawUrl = parts[0] || '';
      const explicitSlug = parts[1] ? sanitizeSlug(parts[1]) : '';
      const explicitTitle = parts[2] || '';

      if (!rawUrl) return;
      const finalSlug = explicitSlug
        ? ensureUniqueSlug(explicitSlug, used, activeBatchSuffix)
        : generateBatchSlug(rawUrl, idx, batchStrategy, batchPrefix, activeBatchSuffix, used);

      parsed.push({
        rowId: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        baseUrl: rawUrl,
        slug: finalSlug,
        title: explicitTitle,
        slugTouched: Boolean(explicitSlug),
      });
    });

    return parsed;
  };

  const handleLoadBulkText = () => {
    setError('');
    const parsed = parseLinesToRows(bulkPasteText);
    if (parsed.length === 0) {
      setError('Tempel minimal satu URL di kotak daftar terlebih dahulu.');
      return;
    }

    setBatchRows((prev) => {
      const nonEmptyExisting = prev.filter((r) => r.baseUrl.trim() !== '');
      const combined = [...nonEmptyExisting, ...parsed];
      return reapplyStrategyToRows(
        combined,
        batchStrategy,
        batchPrefix,
        activeBatchSuffix,
        false
      );
    });
    setBulkPasteText('');
  };

  const handleRowUrlChange = (rowId: string, value: string) => {
    setError('');
    setBatchRows((prev) => {
      const updated = prev.map((row) =>
        row.rowId === rowId ? { ...row, baseUrl: value } : row
      );
      return reapplyStrategyToRows(
        updated,
        batchStrategy,
        batchPrefix,
        activeBatchSuffix,
        false
      );
    });
  };

  const handleRowPaste = (
    rowId: string,
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted.includes('\n')) return;

    e.preventDefault();
    const parsed = parseLinesToRows(pasted);
    if (parsed.length === 0) return;

    setError('');
    setBatchRows((prev) => {
      const targetIndex = prev.findIndex((r) => r.rowId === rowId);
      if (targetIndex === -1) return prev;
      const before = prev.slice(0, targetIndex);
      const after = prev
        .slice(targetIndex + 1)
        .filter((r) => r.baseUrl.trim() !== '');
      const merged = [...before, ...parsed, ...after];
      while (merged.length < 5) {
        merged.push(...createEmptyRows(1));
      }
      return reapplyStrategyToRows(
        merged,
        batchStrategy,
        batchPrefix,
        activeBatchSuffix,
        false
      );
    });
  };

  const handleRowSlugChange = (rowId: string, value: string) => {
    setError('');
    setBatchRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? { ...row, slug: value, slugTouched: value.trim().length > 0 }
          : row
      )
    );
  };

  const handleRowTitleChange = (rowId: string, value: string) => {
    setError('');
    setBatchRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, title: value } : row))
    );
  };

  const handleDeleteRow = (rowId: string) => {
    setBatchRows((prev) => {
      const filtered = prev.filter((r) => r.rowId !== rowId);
      return filtered.length === 0 ? createEmptyRows(1) : filtered;
    });
  };

  const handleAddRows = (count = 5) => {
    setBatchRows((prev) => [...prev, ...createEmptyRows(count)]);
  };

  const handleStrategyChange = (nextStrategy: BatchSlugStrategy) => {
    setBatchStrategy(nextStrategy);
    setBatchRows((prev) =>
      reapplyStrategyToRows(prev, nextStrategy, batchPrefix, activeBatchSuffix, true)
    );
  };

  const handlePrefixChange = (nextPrefix: string) => {
    setBatchPrefix(nextPrefix);
    if (batchStrategy === 'prefix-numbered') {
      setBatchRows((prev) =>
        reapplyStrategyToRows(prev, 'prefix-numbered', nextPrefix, activeBatchSuffix, true)
      );
    }
  };

  const handleBatchSuffixPresetChange = (nextPreset: string) => {
    setBatchSuffixPreset(nextPreset);
    const nextSuffix =
      nextPreset === 'custom' ? normalizeSlugSuffix(batchCustomSuffix) : nextPreset;
    setBatchRows((prev) =>
      reapplyStrategyToRows(prev, batchStrategy, batchPrefix, nextSuffix, true)
    );
  };

  const handleBatchCustomSuffixChange = (nextCustom: string) => {
    setBatchCustomSuffix(nextCustom);
    if (batchSuffixPreset === 'custom') {
      const nextSuffix = normalizeSlugSuffix(nextCustom);
      setBatchRows((prev) =>
        reapplyStrategyToRows(prev, batchStrategy, batchPrefix, nextSuffix, true)
      );
    }
  };

  const batchValidation = useMemo(() => {
    const used = new Set<string>(existingSlugs);
    const seenInBatch = new Set<string>();
    const rowIssues = new Map<string, string>();
    let validCount = 0;

    for (const row of batchRows) {
      const trimmedUrl = row.baseUrl.trim();
      if (!trimmedUrl) continue;

      if (!isValidHttpUrl(trimmedUrl)) {
        rowIssues.set(row.rowId, 'URL tidak valid');
        continue;
      }

      const cleaned = sanitizeSlug(row.slug);
      if (!cleaned) {
        rowIssues.set(row.rowId, 'Slug wajib diisi');
        continue;
      }
      if (used.has(cleaned)) {
        rowIssues.set(row.rowId, 'Slug sudah terpakai');
        continue;
      }
      if (seenInBatch.has(cleaned)) {
        rowIssues.set(row.rowId, 'Slug duplikat di daftar');
        continue;
      }

      seenInBatch.add(cleaned);
      validCount += 1;
    }

    return { rowIssues, validCount };
  }, [batchRows, existingSlugs]);

  const bulkTextareaUrls = useMemo(() => {
    if (!bulkPasteText.trim()) return [];
    return bulkPasteText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [bulkPasteText]);

  const totalReadyCount = useMemo(() => {
    if (bulkTextareaUrls.length === 0) return batchValidation.validCount;
    let validTextCount = 0;
    for (const line of bulkTextareaUrls) {
      const firstPart = (line.split(/\s*\|\s*|\t+/)[0] || '').trim();
      if (isValidHttpUrl(firstPart)) validTextCount += 1;
    }
    return batchValidation.validCount + validTextCount;
  }, [bulkTextareaUrls, batchValidation.validCount]);

  const handleBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const filledFromRows = batchRows.filter((r) => r.baseUrl.trim() !== '');
    let workingRows = filledFromRows;

    if (bulkPasteText.trim()) {
      const parsedFromBox = parseLinesToRows(bulkPasteText);
      if (parsedFromBox.length > 0) {
        const combined = [...filledFromRows, ...parsedFromBox];
        workingRows = reapplyStrategyToRows(
          combined,
          batchStrategy,
          batchPrefix,
          activeBatchSuffix,
          false
        );
      }
    }

    if (workingRows.length === 0) {
      setError(
        'Belum ada URL yang dimasukkan. Tempel URL di kotak "Tempel Banyak URL Sekaligus" atau isi langsung pada baris daftar di bawah.'
      );
      return;
    }

    // Validasi seluruh baris gabungan
    const used = new Set<string>(existingSlugs);
    const seen = new Set<string>();
    for (let i = 0; i < workingRows.length; i++) {
      const row = workingRows[i];
      const trimmedUrl = row.baseUrl.trim();
      if (!isValidHttpUrl(trimmedUrl)) {
        // Pindahkan ke tabel agar pengguna bisa melihat dan memperbaiki baris yang salah
        setBatchRows(
          workingRows.length >= 5
            ? workingRows
            : [...workingRows, ...createEmptyRows(5 - workingRows.length)]
        );
        setBulkPasteText('');
        setError(
          `URL pada baris ke-${i + 1} belum valid. Pastikan diawali https:// atau http://.`
        );
        return;
      }
      const cleaned = sanitizeSlug(row.slug);
      if (!cleaned || used.has(cleaned) || seen.has(cleaned)) {
        setBatchRows(
          workingRows.length >= 5
            ? workingRows
            : [...workingRows, ...createEmptyRows(5 - workingRows.length)]
        );
        setBulkPasteText('');
        setError(
          `Slug "${cleaned || '(kosong)'}" pada baris ke-${i + 1} sudah terpakai atau duplikat. Silakan ubah slug baris tersebut.`
        );
        return;
      }
      seen.add(cleaned);
    }

    const payloads: NewShortLinkPayload[] = workingRows.map((row) => {
      const trimmedUrl = row.baseUrl.trim();
      const detectedPlatform = detectPlatform(trimmedUrl);
      const finalSlug = sanitizeSlug(row.slug);
      const finalTarget = buildFinalTargetUrl(trimmedUrl, {
        utmSource,
        utmMedium,
        utmCampaign,
        shopeeSubId,
      });
      const finalTitle =
        row.title.trim() || `${platformLabel(detectedPlatform)} — ${finalSlug}`;

      return {
        slug: finalSlug,
        linkDomain: cleanSelectedDomain,
        baseUrl: trimmedUrl,
        targetUrl: finalTarget,
        title: finalTitle,
        description: description.trim(),
        platform: detectedPlatform,
        category,
        delaySeconds: Number(delaySeconds) || 0,
        active: true,
        utmSource: utmSource.trim(),
        utmMedium: utmMedium.trim(),
        utmCampaign: utmCampaign.trim(),
        shopeeSubId: shopeeSubId.trim(),
      };
    });

    onSaveBatch(payloads);
    setRecentResults(
      payloads.map((p) => ({
        slug: p.slug,
        linkDomain: p.linkDomain || cleanSelectedDomain,
        title: p.title,
        targetUrl: p.targetUrl,
      }))
    );
    setBatchRows(createEmptyRows(5));
    setBulkPasteText('');
    setError('');
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      // Abaikan jika clipboard diblokir
    }
  };

  return (
    <section
      aria-label={editingLink ? 'Edit short link' : 'Buat short link baru'}
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {editingLink ? `Edit Short Link: /${editingLink.slug}` : 'Buat Short Link Baru'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Alihkan tautan pendek dari <span className="font-mono text-slate-700">{domainHost}</span> ke website, halaman, media, atau URL tujuan apa saja.
          </p>
        </div>

        {editingLink ? (
          <button
            type="button"
            onClick={onCancelEdit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Batal Edit</span>
          </button>
        ) : (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('single');
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'single'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Satu Link
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('multi');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'multi'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListPlus className="w-3.5 h-3.5" />
              <span>Multi Link (Massal)</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2">
            <label
              htmlFor="composer-domain-select"
              className="text-xs font-medium text-slate-700 whitespace-nowrap shrink-0"
            >
              Domain Short Link:
            </label>
            <select
              id="composer-domain-select"
              value={cleanSelectedDomain}
              onChange={(e) => {
                setSelectedDomain(e.target.value);
                setError('');
              }}
              className="flex-1 min-w-0 h-9 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
            >
              {domainOptions.map((d) => (
                <option key={d} value={d}>
                  {d.replace(/^https?:\/\//, '')}
                  {d === sanitizeDomain(settings.baseDomain) ? ' (Default)' : ''}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setAddingDomainOpen((prev) => !prev);
              setError('');
            }}
            className="h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{addingDomainOpen ? 'Tutup' : 'Tambah Domain'}</span>
          </button>
        </div>

        {addingDomainOpen && (
          <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200">
            <input
              type="text"
              aria-label="Nama domain github.io baru"
              value={newDomainText}
              onChange={(e) => {
                setNewDomainText(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickAddDomain();
                }
              }}
              placeholder="Contoh: akun2.github.io atau https://cdnbaru.github.io"
              className="flex-1 h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
            />
            <button
              type="button"
              onClick={handleQuickAddDomain}
              className="h-9 px-3.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Simpan & Pilih Domain
            </button>
          </div>
        )}
      </div>

      {mode === 'single' ? (
        <form onSubmit={handleSingleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5">
              <label htmlFor="target-url-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                URL Tujuan (Website, Halaman, Media, Toko Online, dll.)
              </label>
              <input
                id="target-url-input"
                type="url"
                required
                value={baseUrl}
                onChange={(e) => handleBaseUrlChange(e.target.value)}
                placeholder="https://contoh-website.com/halaman atau URL tujuan lainnya"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
              />
              {baseUrl.trim() && (
                <p className="text-xs text-slate-500 mt-1.5">
                  Terdeteksi: <span className="font-medium text-slate-800">{platformLabel(platform)}</span>
                </p>
              )}
            </div>

            <div className="lg:col-span-5">
              <label htmlFor="custom-slug-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Custom Short Link & Akhiran
              </label>
              <div className="flex items-stretch gap-2">
                <div className="flex-1 min-w-0 flex items-stretch h-10 border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-orange-500/20 focus-within:border-orange-600">
                  <span className="inline-flex items-center px-2.5 bg-slate-50 border-r border-slate-200 font-mono text-xs text-slate-500 whitespace-nowrap max-w-[140px] truncate">
                    {prefixDisplay}
                  </span>
                  <input
                    id="custom-slug-input"
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlug(e.target.value);
                      setError('');
                    }}
                    placeholder="pjxgbq"
                    className="flex-1 min-w-0 px-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleRandomSlug}
                    title="Buat slug acak"
                    className="inline-flex items-center gap-1 px-2.5 bg-slate-50 border-l border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Acak</span>
                  </button>
                </div>

                <select
                  aria-label="Akhiran ekstensi slug"
                  value={suffixPreset}
                  onChange={(e) => {
                    setSuffixPreset(e.target.value);
                    setError('');
                  }}
                  className="h-10 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600 shrink-0"
                >
                  {SUFFIX_PRESETS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {suffixPreset === 'custom' && (
                <div className="mt-2">
                  <input
                    type="text"
                    aria-label="Akhiran slug kustom"
                    value={customSuffix}
                    onChange={(e) => setCustomSuffix(e.target.value)}
                    placeholder="Contoh: .mov atau .webp"
                    className="w-full h-8 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                  />
                </div>
              )}

              <p className="font-mono text-[11px] text-slate-500 mt-1.5 truncate">
                Hasil: {previewShortUrl}
              </p>
            </div>

            <div className="lg:col-span-2 flex flex-col justify-start">
              <label htmlFor="category-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Kategori
              </label>
              <select
                id="category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-7">
              <label htmlFor="link-title-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Judul Tautan (Juga tampil di preview WhatsApp / Telegram)
              </label>
              <input
                id="link-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Halaman Website Utama, Video Panduan, atau Link Unduhan"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
              />
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="platform-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Jenis Tujuan
              </label>
              <select
                id="platform-select"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlatformType)}
                className="w-full h-10 px-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
              >
                <option value="custom">Website / URL Umum</option>
                <option value="shopee">Shopee</option>
                <option value="tokopedia">Tokopedia</option>
                <option value="tiktok">TikTok</option>
                <option value="lazada">Lazada</option>
                <option value="blibli">Blibli</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
              >
                {editingLink ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{editingLink ? 'Simpan' : 'Buat Link'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Opsi Lanjutan (UTM Tracking, Parameter sub_id, Deskripsi Sosial & Delay)</span>
            </button>
          </div>

          {showAdvanced && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <label htmlFor="og-desc-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Deskripsi Preview Sosial (og:description)
                </label>
                <input
                  id="og-desc-input"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Keterangan singkat saat link dibagikan ke WhatsApp atau Telegram"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>

              <div>
                <label htmlFor="shopee-subid-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Parameter sub_id (Opsional)
                </label>
                <input
                  id="shopee-subid-input"
                  type="text"
                  value={shopeeSubId}
                  onChange={(e) => setShopeeSubId(e.target.value)}
                  placeholder="ig_story / bio / newsletter"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>

              <div>
                <label htmlFor="delay-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jeda Redirect
                </label>
                <select
                  id="delay-select"
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                >
                  <option value={0}>0 detik (Langsung alihkan)</option>
                  <option value={1}>1 detik (Tampilkan halaman jeda)</option>
                  <option value={2}>2 detik (Tampilkan halaman jeda)</option>
                  <option value={3}>3 detik (Tampilkan halaman jeda)</option>
                </select>
              </div>

              <div>
                <label htmlFor="utm-source-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                  utm_source
                </label>
                <input
                  id="utm-source-input"
                  type="text"
                  value={utmSource}
                  onChange={(e) => setUtmSource(e.target.value)}
                  placeholder="newscdn"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>

              <div>
                <label htmlFor="utm-medium-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                  utm_medium
                </label>
                <input
                  id="utm-medium-input"
                  type="text"
                  value={utmMedium}
                  onChange={(e) => setUtmMedium(e.target.value)}
                  placeholder="shortlink"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="utm-campaign-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                  utm_campaign
                </label>
                <input
                  id="utm-campaign-input"
                  type="text"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="promo_gajian_desember"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>

              {computedTargetUrl && (
                <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="text-[11px] font-medium text-slate-500 mb-0.5">
                    URL Tujuan Final dengan Parameter Tracking:
                  </div>
                  <div className="font-mono text-xs text-slate-700 break-all">{computedTargetUrl}</div>
                </div>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {error}
            </p>
          )}
        </form>
      ) : (
        <form onSubmit={handleBatchSubmit} className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7">
              <label htmlFor="bulk-url-textarea" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tempel Banyak URL Sekaligus (1 URL per baris, atau format URL | slug | judul)
              </label>
              <textarea
                id="bulk-url-textarea"
                rows={4}
                value={bulkPasteText}
                onChange={(e) => {
                  setBulkPasteText(e.target.value);
                  setError('');
                }}
                placeholder={
                  'https://contoh-website.com/halaman-1\nhttps://cdn-contoh.com/video/panduan.mp4\nhttps://blog-anda.com/artikel-terbaru\nhttps://docs.google.com/forms/d/e/contoh\nhttps://s.shopee.co.id/7Kj9LmN1'
                }
                className="w-full p-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                <span className="text-[11px] text-slate-500">
                  {bulkTextareaUrls.length > 0
                    ? `${bulkTextareaUrls.length} baris siap diproses (langsung klik Buat Short Link atau masukkan ke tabel untuk edit slug).`
                    : 'Tempel 5+ link lalu klik Masukkan ke Daftar Baris atau langsung klik Buat Short Link.'}
                </span>
                <button
                  type="button"
                  onClick={handleLoadBulkText}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Masukkan ke Daftar Baris</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
              <div>
                <span className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Pola Slug Pendek Otomatis
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStrategyChange('from-url')}
                    className={`px-3 py-2 text-left text-xs rounded-lg border transition-colors ${
                      batchStrategy === 'from-url'
                        ? 'bg-white border-orange-600 text-slate-900 font-medium'
                        : 'bg-white/60 border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    Sesuai Link yang Dimasukkan (contoh:{' '}
                    <span className="font-mono">/pjxgbq{activeBatchSuffix}</span>)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStrategyChange('prefix-numbered')}
                    className={`px-3 py-2 text-left text-xs rounded-lg border transition-colors ${
                      batchStrategy === 'prefix-numbered'
                        ? 'bg-white border-orange-600 text-slate-900 font-medium'
                        : 'bg-white/60 border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    Pola Slug Sama + Urutan (contoh:{' '}
                    <span className="font-mono">/promo-1{activeBatchSuffix}</span>)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStrategyChange('random')}
                    className={`px-3 py-2 text-left text-xs rounded-lg border transition-colors ${
                      batchStrategy === 'random'
                        ? 'bg-white border-orange-600 text-slate-900 font-medium'
                        : 'bg-white/60 border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    Slug Acak Pendek (contoh:{' '}
                    <span className="font-mono">/a8k2m9{activeBatchSuffix}</span>)
                  </button>
                </div>
              </div>

              {batchStrategy === 'prefix-numbered' && (
                <div>
                  <label htmlFor="batch-prefix-input" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Slug Dasar
                  </label>
                  <input
                    id="batch-prefix-input"
                    type="text"
                    value={batchPrefix}
                    onChange={(e) => handlePrefixChange(e.target.value)}
                    placeholder="promo-shopee"
                    className="w-full h-9 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="batch-suffix-select" className="block text-xs font-medium text-slate-700 mb-1">
                    Akhiran Slug (Ekstensi)
                  </label>
                  <select
                    id="batch-suffix-select"
                    value={batchSuffixPreset}
                    onChange={(e) => handleBatchSuffixPresetChange(e.target.value)}
                    className="w-full h-9 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                  >
                    {SUFFIX_PRESETS.map((opt) => (
                      <option key={opt.value || 'none'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="batch-category-select" className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori Semua Link
                  </label>
                  <select
                    id="batch-category-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {batchSuffixPreset === 'custom' && (
                <div>
                  <label htmlFor="batch-custom-suffix" className="block text-xs font-medium text-slate-700 mb-1">
                    Akhiran Kustom
                  </label>
                  <input
                    id="batch-custom-suffix"
                    type="text"
                    value={batchCustomSuffix}
                    onChange={(e) => handleBatchCustomSuffixChange(e.target.value)}
                    placeholder="Contoh: .mov atau .webp"
                    className="w-full h-9 px-2.5 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Daftar Input Multi Link ({batchRows.length} baris · {batchValidation.validCount} siap dibuat)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddRows(5)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah 5 Baris</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBatchRows(createEmptyRows(5))}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Bersihkan
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {batchRows.map((row, index) => {
                const issue = batchValidation.rowIssues.get(row.rowId);
                const cleanRowSlug = sanitizeSlug(row.slug);
                const rowShortUrl = cleanRowSlug
                  ? buildShortUrl(settings, cleanRowSlug, undefined, cleanSelectedDomain)
                  : '';
                const detected = row.baseUrl.trim() ? detectPlatform(row.baseUrl) : null;

                return (
                  <div key={row.rowId} className="p-3 sm:px-4 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
                    <div className="lg:col-span-5 flex items-start gap-2.5">
                      <span className="w-6 h-9 inline-flex items-center justify-center font-mono tabular-nums text-xs font-semibold text-slate-400 shrink-0">
                        {index + 1}.
                      </span>
                      <div className="flex-1 min-w-0">
                        <input
                          type="url"
                          aria-label={`URL Tujuan baris ${index + 1}`}
                          value={row.baseUrl}
                          onChange={(e) => handleRowUrlChange(row.rowId, e.target.value)}
                          onPaste={(e) => handleRowPaste(row.rowId, e)}
                          placeholder={`https://contoh-website.com/... (Baris ${index + 1})`}
                          className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
                        />
                        {detected && (
                          <div className="text-[11px] text-slate-500 mt-1">
                            {platformLabel(detected)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-4">
                      <div className="flex items-stretch h-9 border border-slate-300 rounded-lg overflow-hidden focus-within:border-orange-600">
                        <span className="inline-flex items-center px-2 bg-slate-50 border-r border-slate-200 font-mono text-[11px] text-slate-500 whitespace-nowrap max-w-[130px] truncate">
                          {prefixDisplay}
                        </span>
                        <input
                          type="text"
                          aria-label={`Slug pendek baris ${index + 1}`}
                          value={row.slug}
                          onChange={(e) => handleRowSlugChange(row.rowId, e.target.value)}
                          placeholder={`pjxgbq${activeBatchSuffix}`}
                          className="flex-1 min-w-0 px-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                      {issue ? (
                        <div className="text-[11px] font-medium text-red-600 mt-1">{issue}</div>
                      ) : rowShortUrl ? (
                        <div className="font-mono text-[11px] text-slate-500 mt-1 truncate">
                          {rowShortUrl}
                        </div>
                      ) : null}
                    </div>

                    <div className="lg:col-span-3 flex items-start gap-2">
                      <input
                        type="text"
                        aria-label={`Judul tautan baris ${index + 1}`}
                        value={row.title}
                        onChange={(e) => handleRowTitleChange(row.rowId, e.target.value)}
                        placeholder="Judul tautan (opsional)"
                        className="flex-1 min-w-0 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(row.rowId)}
                        aria-label={`Hapus baris ${index + 1}`}
                        className="h-9 w-9 inline-flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-slate-200 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Opsi Lanjutan Massal (UTM Tracking, Parameter sub_id & Delay)</span>
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>
                Buat {totalReadyCount > 0 ? `${totalReadyCount} ` : ''}Short Link Sekaligus
              </span>
            </button>
          </div>

          {showAdvanced && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label htmlFor="batch-shopee-subid" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Parameter sub_id (Opsional)
                </label>
                <input
                  id="batch-shopee-subid"
                  type="text"
                  value={shopeeSubId}
                  onChange={(e) => setShopeeSubId(e.target.value)}
                  placeholder="ig_story / wa_grup"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>
              <div>
                <label htmlFor="batch-utm-source" className="block text-xs font-medium text-slate-700 mb-1.5">
                  utm_source
                </label>
                <input
                  id="batch-utm-source"
                  type="text"
                  value={utmSource}
                  onChange={(e) => setUtmSource(e.target.value)}
                  placeholder="newscdn"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>
              <div>
                <label htmlFor="batch-utm-campaign" className="block text-xs font-medium text-slate-700 mb-1.5">
                  utm_campaign
                </label>
                <input
                  id="batch-utm-campaign"
                  type="text"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="promo_massal"
                  className="w-full h-9 px-3 font-mono text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                />
              </div>
              <div>
                <label htmlFor="batch-delay" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jeda Redirect
                </label>
                <select
                  id="batch-delay"
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-orange-600"
                >
                  <option value={0}>0 detik (Langsung alihkan)</option>
                  <option value={1}>1 detik</option>
                  <option value={2}>2 detik</option>
                  <option value={3}>3 detik</option>
                </select>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {error}
            </p>
          )}
        </form>
      )}

      {recentResults.length > 0 && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-emerald-950">
                {recentResults.length} Short Link Baru Siap Disalin
              </h3>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                Salin seluruh hasil sekaligus atau salin satu per satu untuk langsung dibagikan.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allUrls = recentResults
                    .map((item) => buildShortUrl(settings, item.slug, undefined, item.linkDomain))
                    .join('\n');
                  copyText(allUrls, 'batch-all-urls');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'batch-all-urls' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Semua URL Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Semua Short Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const withTitles = recentResults
                    .map(
                      (item) =>
                        `${item.title}\n${buildShortUrl(settings, item.slug, undefined, item.linkDomain)}`
                    )
                    .join('\n\n');
                  copyText(withTitles, 'batch-with-titles');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'batch-with-titles' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Judul + Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setRecentResults([])}
                aria-label="Tutup daftar hasil"
                className="p-1.5 text-emerald-800 hover:bg-emerald-200/60 rounded-md"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="bg-white border border-emerald-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {recentResults.map((item, idx) => {
              const fullShort = buildShortUrl(settings, item.slug, undefined, item.linkDomain);
              const key = `recent-${item.linkDomain}-${item.slug}`;
              return (
                <div
                  key={key}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono tabular-nums text-slate-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="font-mono font-semibold text-orange-700 truncate">
                        {fullShort}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate pl-5">
                      {item.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(fullShort, key)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0"
                  >
                    {copiedKey === key ? (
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
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
