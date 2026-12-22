import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Download, FolderArchive, Menu } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ExportView } from './components/ExportView';
import { LinkComposer, NewShortLinkPayload } from './components/LinkComposer';
import { LinkTable } from './components/LinkTable';
import { PreviewRedirectView } from './components/PreviewRedirectView';
import { QrModal } from './components/QrModal';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import {
  DEFAULT_FALLBACK_REDIRECT_URL,
  DEFAULT_SETTINGS,
  INITIAL_LINKS,
} from './data/defaultData';
import {
  OperationType,
  auth,
  buildScopedRedirectKey,
  checkIsOwnerAccount,
  db,
  handleFirestoreError,
  isQuotaExceededError,
  sanitizeDomainSettingsDoc,
  sanitizeShortLinkDoc,
  slugToRedirectDocId,
} from './firebase';
import { ActiveView, DomainSettings, ShortLinkItem } from './types/shortlink';
import {
  deleteLinkFromD1,
  normalizeWorkerUrl,
  syncAllLinksToD1,
  syncBatchLinksToD1,
  syncConfigToD1,
  syncSingleLinkToD1,
  testWorkerConnection,
} from './utils/cloudflareSync';
import { exportGitHubPagesZip, generateLinksJson } from './utils/githubPagesGenerator';
import {
  loadLinks,
  loadSettings,
  loadWorkerUrl,
  saveLinks,
  saveSettings,
  saveWorkerUrl,
} from './utils/storage';
import {
  getFullSlugPath,
  getLinkDomain,
  normalizeDomainList,
  sanitizeDomain,
} from './utils/urlHelpers';

const VIEW_TITLES: Record<ActiveView, string> = {
  links: 'Daftar Short Link',
  export: 'Ekspor GitHub Pages',
  preview: 'Preview & Uji Redirect',
  settings: 'Pengaturan Domain',
};

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value) {
    return value;
  }
  return new Date().toISOString();
}

function getPublicRedirectQuerySlug(): string {
  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get('go') || params.get('s') || params.get('to') || '';
  const hashRaw = window.location.hash || '';
  const hashSlug = hashRaw.startsWith('#/') ? hashRaw.slice(2) : '';
  return (querySlug || hashSlug).trim().toLowerCase().replace(/^\/+|\/+$/g, '');
}

export default function App() {
  const [queryRedirectSlug] = useState<string>(() => getPublicRedirectQuerySlug());
  const [queryRedirectStatus, setQueryRedirectStatus] = useState<
    'idle' | 'loading' | 'not-found'
  >(() => (getPublicRedirectQuerySlug() ? 'loading' : 'idle'));

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isOwnerAuthenticated, setIsOwnerAuthenticated] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [links, setLinks] = useState<ShortLinkItem[]>(() => loadLinks());
  const [settings, setSettings] = useState<DomainSettings>(() => loadSettings());
  const [workerUrl, setWorkerUrl] = useState<string>(() => loadWorkerUrl());

  const [activeView, setActiveView] = useState<ActiveView>('links');
  const [editingLink, setEditingLink] = useState<ShortLinkItem | null>(null);
  const [qrLink, setQrLink] = useState<ShortLinkItem | null>(null);
  const [previewLinkId, setPreviewLinkId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [quotaReached, setQuotaReached] = useState(false);

  // Tangani short link mode query (?go=slug) lewat Cloudflare Worker + D1 (jika aktif) atau links.json statis
  useEffect(() => {
    if (!queryRedirectSlug) return;
    let cancelled = false;

    const normalizeHost = (raw: string) =>
      raw.trim().toLowerCase().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');

    (async () => {
      const currentHost = normalizeHost(window.location.hostname) || 'newscdn.github.io';
      let fallbackUrl = DEFAULT_FALLBACK_REDIRECT_URL;
      const cleanWorker = normalizeWorkerUrl(workerUrl);

      if (cleanWorker) {
        try {
          const workerRes = await fetch(
            `${cleanWorker}/r?d=${encodeURIComponent(currentHost)}&s=${encodeURIComponent(queryRedirectSlug)}`,
            { cache: 'no-store' }
          );
          if (cancelled) return;
          if (workerRes.ok) {
            const wJson = await workerRes.json();
            if (typeof wJson?.fallbackUrl === 'string' && /^https?:\/\//i.test(wJson.fallbackUrl.trim())) {
              fallbackUrl = wJson.fallbackUrl.trim();
            }
            if (wJson?.found && wJson?.url && /^https?:\/\//i.test(String(wJson.url))) {
              const delayMs = Math.max(0, Number(wJson.delay) || 0) * 1000;
              if (delayMs <= 0) {
                window.location.replace(wJson.url);
              } else {
                setTimeout(() => window.location.replace(wJson.url), delayMs);
              }
              return;
            }
            setQueryRedirectStatus('not-found');
            window.location.replace(fallbackUrl);
            return;
          }
        } catch {
          // Lanjut ke fallback links.json jika Worker tidak terjangkau
        }
      }
      const primaryUrl =
        currentHost === 'newscdn.github.io'
          ? '/links.json'
          : 'https://newscdn.github.io/links.json';

      try {
        const res = await fetch(primaryUrl, { cache: 'no-store' });
        if (cancelled) return;
        if (res.ok) {
          const json = await res.json();
          if (typeof json?.fallbackUrl === 'string' && /^https?:\/\//i.test(json.fallbackUrl.trim())) {
            fallbackUrl = json.fallbackUrl.trim();
          }
          let entry = json?.byDomain?.[currentHost]?.[queryRedirectSlug];
          if (!entry && json?.links) {
            const dataHost = normalizeHost(String(json?.domain || ''));
            if (!json?.byDomain || !dataHost || dataHost === currentHost) {
              entry = json.links[queryRedirectSlug];
            }
          }
          if (entry?.url && entry?.active !== false && /^https?:\/\//i.test(String(entry.url))) {
            const delayMs = Math.max(0, Number(entry.delay) || 0) * 1000;
            if (delayMs <= 0) {
              window.location.replace(entry.url);
            } else {
              setTimeout(() => {
                window.location.replace(entry.url);
              }, delayMs);
            }
            return;
          }
        }
      } catch {
        // Abaikan jika links.json belum tersedia
      }

      if (!cancelled) {
        setQueryRedirectStatus('not-found');
        window.location.replace(fallbackUrl);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [queryRedirectSlug, workerUrl]);

  // Pantau status autentikasi Firebase
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      const ownerOk = await checkIsOwnerAccount(nextUser);
      if (!active) return;
      setUser(nextUser);
      setIsOwnerAuthenticated(ownerOk);
      setAuthReady(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Muat pengaturan dan daftar short link dari Firestore saat pemilik terautentikasi
  useEffect(() => {
    if (!authReady || !isOwnerAuthenticated || !user) return;
    let cancelled = false;
    setWorkspaceLoading(true);

    (async () => {
      const uid = user.uid;
      let loadedSettings = DEFAULT_SETTINGS;

      try {
        const settingsSnap = await getDoc(doc(db, 'settings', 'domain'));
        if (cancelled) return;

        if (settingsSnap.exists()) {
          const raw = settingsSnap.data();
          const nextBase = sanitizeDomain(raw.baseDomain ?? DEFAULT_SETTINGS.baseDomain);
          loadedSettings = {
            ...DEFAULT_SETTINGS,
            baseDomain: nextBase,
            domains: normalizeDomainList(
              Array.isArray(raw.domains) ? raw.domains : DEFAULT_SETTINGS.domains,
              nextBase
            ),
            pathPrefix: raw.pathPrefix ?? DEFAULT_SETTINGS.pathPrefix,
            preferredMode: raw.preferredMode ?? DEFAULT_SETTINGS.preferredMode,
            rootFallbackUrl: raw.rootFallbackUrl || DEFAULT_FALLBACK_REDIRECT_URL,
            brandName: raw.brandName ?? DEFAULT_SETTINGS.brandName,
            defaultDelaySeconds: Number(raw.defaultDelaySeconds ?? DEFAULT_SETTINGS.defaultDelaySeconds),
            defaultSlugSuffix: raw.defaultSlugSuffix ?? DEFAULT_SETTINGS.defaultSlugSuffix,
            showPublicDirectoryOnRoot: Boolean(raw.showPublicDirectoryOnRoot),
          };
          setSettings(loadedSettings);
          saveSettings(loadedSettings);
        }

        const linksQuery = query(
          collection(db, 'links'),
          where('ownerId', '==', uid),
          limit(500)
        );
        const linksSnap = await getDocs(linksQuery);
        if (cancelled) return;

        if (!settingsSnap.exists()) {
          // Inisialisasi satu kali saat database masih kosong
          const localSeedLinks = loadLinks();
          const seedLinks = (localSeedLinks.length > 0 ? localSeedLinks : INITIAL_LINKS).slice(0, 10);
          const seedSettings = loadSettings();
          const batch = writeBatch(db);

          const cleanSettingsDoc = sanitizeDomainSettingsDoc(seedSettings, uid);
          batch.set(doc(db, 'settings', 'domain'), {
            ...cleanSettingsDoc,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'publicConfig', 'site'), {
            fallbackUrl: cleanSettingsDoc.rootFallbackUrl || DEFAULT_FALLBACK_REDIRECT_URL,
            ownerId: uid,
            updatedAt: serverTimestamp(),
          });

          for (const item of seedLinks) {
            const cleanDoc = sanitizeShortLinkDoc(item, uid, seedSettings.baseDomain);
            batch.set(doc(db, 'links', cleanDoc.id), {
              ...cleanDoc,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            const fullPath = getFullSlugPath(seedSettings, cleanDoc.slug);
            if (fullPath) {
              const redirectId = slugToRedirectDocId(
                buildScopedRedirectKey(cleanDoc.linkDomain, fullPath)
              );
              batch.set(doc(db, 'redirects', redirectId), {
                linkId: cleanDoc.id,
                fullPath,
                targetUrl: cleanDoc.targetUrl,
                title: cleanDoc.title,
                delaySeconds: cleanDoc.delaySeconds,
                active: cleanDoc.active,
                ownerId: uid,
                updatedAt: serverTimestamp(),
              });
            }
          }

          await batch.commit();
          if (cancelled) return;
          setSettings(seedSettings);
          setLinks(seedLinks);
          saveSettings(seedSettings);
          saveLinks(seedLinks);
        } else {
          const fetchedLinks: ShortLinkItem[] = linksSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              slug: String(data.slug || ''),
              linkDomain: sanitizeDomain(String(data.linkDomain || loadedSettings.baseDomain)),
              baseUrl: String(data.baseUrl || ''),
              targetUrl: String(data.targetUrl || ''),
              title: String(data.title || ''),
              description: String(data.description || ''),
              platform: data.platform || 'custom',
              category: String(data.category || 'Umum'),
              delaySeconds: Number(data.delaySeconds) || 0,
              active: Boolean(data.active),
              utmSource: String(data.utmSource || ''),
              utmMedium: String(data.utmMedium || ''),
              utmCampaign: String(data.utmCampaign || ''),
              shopeeSubId: String(data.shopeeSubId || ''),
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
            };
          });
          fetchedLinks.sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          setLinks(fetchedLinks);
          saveLinks(fetchedLinks);
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaReached(true);
        } else {
          handleFirestoreError(err, OperationType.LIST, 'links');
        }
      } finally {
        if (!cancelled) {
          setWorkspaceLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, isOwnerAuthenticated, user]);

  const handleLogout = useCallback(async () => {
    setEditingLink(null);
    setQrLink(null);
    setMobileMenuOpen(false);
    setActiveView('links');
    await signOut(auth);
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const domainDisplay = useMemo(
    () => sanitizeDomain(settings.baseDomain).replace(/^https?:\/\//, ''),
    [settings.baseDomain]
  );

  const stats = useMemo(() => {
    const activeCount = links.filter((l) => l.active).length;
    const generalCount = links.filter((l) => l.platform === 'custom').length;
    const marketplaceCount = links.length - generalCount;
    return {
      total: links.length,
      active: activeCount,
      general: generalCount,
      marketplace: marketplaceCount,
    };
  }, [links]);

  const handleSaveLink = async (
    payload: Omit<ShortLinkItem, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    if (!user) return;
    const uid = user.uid;
    const now = new Date().toISOString();

    if (editingId) {
      const existingItem = links.find((l) => l.id === editingId);
      const updatedItem: ShortLinkItem = {
        ...(existingItem || { id: editingId, createdAt: now }),
        ...payload,
        linkDomain: sanitizeDomain(payload.linkDomain || settings.baseDomain),
        id: editingId,
        updatedAt: now,
      };
      const cleanDoc = sanitizeShortLinkDoc(updatedItem, uid, settings.baseDomain);

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'links', editingId), {
          slug: cleanDoc.slug,
          linkDomain: cleanDoc.linkDomain,
          baseUrl: cleanDoc.baseUrl,
          targetUrl: cleanDoc.targetUrl,
          title: cleanDoc.title,
          description: cleanDoc.description,
          platform: cleanDoc.platform,
          category: cleanDoc.category,
          delaySeconds: cleanDoc.delaySeconds,
          active: cleanDoc.active,
          utmSource: cleanDoc.utmSource,
          utmMedium: cleanDoc.utmMedium,
          utmCampaign: cleanDoc.utmCampaign,
          shopeeSubId: cleanDoc.shopeeSubId,
          updatedAt: serverTimestamp(),
        });

        const oldDomain = existingItem
          ? getLinkDomain(existingItem, settings)
          : cleanDoc.linkDomain;
        const oldFullPath = existingItem ? getFullSlugPath(settings, existingItem.slug) : '';
        const newFullPath = getFullSlugPath(settings, cleanDoc.slug);

        if (oldFullPath && (oldFullPath !== newFullPath || oldDomain !== cleanDoc.linkDomain)) {
          batch.delete(
            doc(
              db,
              'redirects',
              slugToRedirectDocId(buildScopedRedirectKey(oldDomain, oldFullPath))
            )
          );
          const anotherUsesLegacy = links.some(
            (l) => l.id !== editingId && getFullSlugPath(settings, l.slug) === oldFullPath
          );
          if (!anotherUsesLegacy) {
            batch.delete(doc(db, 'redirects', slugToRedirectDocId(oldFullPath)));
          }
        }
        if (newFullPath) {
          const newRedirectId = slugToRedirectDocId(
            buildScopedRedirectKey(cleanDoc.linkDomain, newFullPath)
          );
          batch.set(doc(db, 'redirects', newRedirectId), {
            linkId: editingId,
            fullPath: newFullPath,
            targetUrl: cleanDoc.targetUrl,
            title: cleanDoc.title,
            delaySeconds: cleanDoc.delaySeconds,
            active: cleanDoc.active,
            ownerId: uid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaReached(true);
        } else {
          handleFirestoreError(err, OperationType.UPDATE, `links/${editingId}`);
        }
      }

      const nextLinks = links.map((item) => (item.id === editingId ? updatedItem : item));
      setLinks(nextLinks);
      saveLinks(nextLinks);
      setEditingLink(null);
      if (workerUrl) {
        const d1Res = await syncSingleLinkToD1(
          workerUrl,
          user,
          updatedItem,
          settings,
          existingItem
            ? { domainUrl: getLinkDomain(existingItem, settings), slug: existingItem.slug }
            : undefined
        );
        showNotice(
          d1Res.ok
            ? `Short link /${cleanDoc.slug} diperbarui & langsung aktif di Cloudflare D1.`
            : `Short link /${cleanDoc.slug} tersimpan lokal, tapi gagal sync D1 (${d1Res.error}).`
        );
      } else {
        showNotice(`Short link /${cleanDoc.slug} diperbarui. Klik Unduh links.json untuk memperbarui situs live.`);
      }
    } else {
      const newId = `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newItem: ShortLinkItem = {
        ...payload,
        linkDomain: sanitizeDomain(payload.linkDomain || settings.baseDomain),
        id: newId,
        createdAt: now,
        updatedAt: now,
      };
      const cleanDoc = sanitizeShortLinkDoc(newItem, uid, settings.baseDomain);

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'links', cleanDoc.id), {
          ...cleanDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const fullPath = getFullSlugPath(settings, cleanDoc.slug);
        if (fullPath) {
          const redirectId = slugToRedirectDocId(
            buildScopedRedirectKey(cleanDoc.linkDomain, fullPath)
          );
          batch.set(doc(db, 'redirects', redirectId), {
            linkId: cleanDoc.id,
            fullPath,
            targetUrl: cleanDoc.targetUrl,
            title: cleanDoc.title,
            delaySeconds: cleanDoc.delaySeconds,
            active: cleanDoc.active,
            ownerId: uid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaReached(true);
        } else {
          handleFirestoreError(err, OperationType.CREATE, `links/${cleanDoc.id}`);
        }
      }

      const nextLinks = [newItem, ...links];
      setLinks(nextLinks);
      saveLinks(nextLinks);
      const cleanHost = cleanDoc.linkDomain.replace(/^https?:\/\//, '');
      if (workerUrl) {
        const d1Res = await syncSingleLinkToD1(workerUrl, user, newItem, settings);
        showNotice(
          d1Res.ok
            ? `Short link ${cleanHost}/${cleanDoc.slug} langsung aktif di Cloudflare D1!`
            : `Short link dibuat, tapi gagal sync D1 (${d1Res.error}).`
        );
      } else {
        showNotice(`Short link ${cleanHost}/${cleanDoc.slug} dibuat. Klik Unduh links.json lalu unggah ke repo utama.`);
      }
    }
  };

  const handleSaveBatch = async (items: NewShortLinkPayload[]) => {
    if (!user || items.length === 0) return;
    const uid = user.uid;
    const now = new Date().toISOString();
    const newItems: ShortLinkItem[] = items.map((payload, idx) => ({
      ...payload,
      linkDomain: sanitizeDomain(payload.linkDomain || settings.baseDomain),
      id: `lnk-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
      updatedAt: now,
    }));

    try {
      // Firestore batch max 500 writes; 2 writes per item -> chunk size 200 items
      for (let i = 0; i < newItems.length; i += 200) {
        const chunk = newItems.slice(i, i + 200);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const cleanDoc = sanitizeShortLinkDoc(item, uid, settings.baseDomain);
          batch.set(doc(db, 'links', cleanDoc.id), {
            ...cleanDoc,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          const fullPath = getFullSlugPath(settings, cleanDoc.slug);
          if (fullPath) {
            const redirectId = slugToRedirectDocId(
              buildScopedRedirectKey(cleanDoc.linkDomain, fullPath)
            );
            batch.set(doc(db, 'redirects', redirectId), {
              linkId: cleanDoc.id,
              fullPath,
              targetUrl: cleanDoc.targetUrl,
              title: cleanDoc.title,
              delaySeconds: cleanDoc.delaySeconds,
              active: cleanDoc.active,
              ownerId: uid,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaReached(true);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'links');
      }
    }

    const nextLinks = [...newItems, ...links];
    setLinks(nextLinks);
    saveLinks(nextLinks);
    const batchHost = (newItems[0]?.linkDomain || settings.baseDomain).replace(/^https?:\/\//, '');
    if (workerUrl) {
      const d1Res = await syncBatchLinksToD1(workerUrl, user, newItems, settings);
      showNotice(
        d1Res.ok
          ? `${newItems.length} short link (${batchHost}) langsung aktif di Cloudflare D1!`
          : `${newItems.length} link tersimpan lokal, tapi gagal sync D1 (${d1Res.error}).`
      );
    } else {
      showNotice(`${newItems.length} short link (${batchHost}) dibuat. Klik Unduh links.json untuk mempublikasikan.`);
    }
  };

  const handleDeleteLink = async (id: string) => {
    if (!user) return;
    const target = links.find((l) => l.id === id);

    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'links', id));
      if (target) {
        const fullPath = getFullSlugPath(settings, target.slug);
        if (fullPath) {
          const targetDomain = getLinkDomain(target, settings);
          batch.delete(
            doc(db, 'redirects', slugToRedirectDocId(buildScopedRedirectKey(targetDomain, fullPath)))
          );
          const anotherUsesLegacy = links.some(
            (l) => l.id !== id && getFullSlugPath(settings, l.slug) === fullPath
          );
          if (!anotherUsesLegacy) {
            batch.delete(doc(db, 'redirects', slugToRedirectDocId(fullPath)));
          }
        }
      }
      await batch.commit();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaReached(true);
      } else {
        handleFirestoreError(err, OperationType.DELETE, `links/${id}`);
      }
    }

    const nextLinks = links.filter((item) => item.id !== id);
    setLinks(nextLinks);
    saveLinks(nextLinks);
    if (editingLink?.id === id) {
      setEditingLink(null);
    }
    if (target) {
      if (workerUrl) {
        const d1Res = await deleteLinkFromD1(workerUrl, user, target, settings);
        showNotice(
          d1Res.ok
            ? `Short link /${target.slug} dihapus dari Cloudflare D1.`
            : `Short link /${target.slug} dihapus lokal, gagal hapus di D1 (${d1Res.error}).`
        );
      } else {
        showNotice(`Short link /${target.slug} dihapus. Klik Unduh links.json untuk menyinkronkan.`);
      }
    }
  };

  const handleToggleActive = async (id: string) => {
    if (!user) return;
    const target = links.find((l) => l.id === id);
    if (!target) return;
    const nextActive = !target.active;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'links', id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      const fullPath = getFullSlugPath(settings, target.slug);
      if (fullPath) {
        const cleanDoc = sanitizeShortLinkDoc(
          { ...target, active: nextActive },
          user.uid,
          settings.baseDomain
        );
        const redirectId = slugToRedirectDocId(
          buildScopedRedirectKey(cleanDoc.linkDomain, fullPath)
        );
        batch.set(doc(db, 'redirects', redirectId), {
          linkId: cleanDoc.id,
          fullPath,
          targetUrl: cleanDoc.targetUrl,
          title: cleanDoc.title,
          delaySeconds: cleanDoc.delaySeconds,
          active: nextActive,
          ownerId: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaReached(true);
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `links/${id}`);
      }
    }

    const updatedTarget: ShortLinkItem = {
      ...target,
      active: nextActive,
      updatedAt: new Date().toISOString(),
    };
    const nextLinks = links.map((item) => (item.id === id ? updatedTarget : item));
    setLinks(nextLinks);
    saveLinks(nextLinks);
    if (workerUrl) {
      const d1Res = await syncSingleLinkToD1(workerUrl, user, updatedTarget, settings);
      if (!d1Res.ok) {
        showNotice(`Status diubah lokal, gagal sync D1 (${d1Res.error}).`);
      }
    }
  };

  const handleImportLinks = async (imported: ShortLinkItem[]) => {
    if (!user || imported.length === 0) return;
    const uid = user.uid;
    const byKey = new Map<string, ShortLinkItem>();
    for (const item of links) {
      byKey.set(`${getLinkDomain(item, settings)}|${item.slug}`, item);
    }
    const mergedToSave: ShortLinkItem[] = [];
    for (const item of imported) {
      const itemDomain = getLinkDomain(item, settings);
      const mapKey = `${itemDomain}|${item.slug}`;
      const existing = byKey.get(mapKey);
      const nextItem: ShortLinkItem = existing
        ? { ...item, linkDomain: itemDomain, id: existing.id, createdAt: existing.createdAt }
        : { ...item, linkDomain: itemDomain };
      byKey.set(mapKey, nextItem);
      mergedToSave.push(nextItem);
    }

    try {
      for (let i = 0; i < mergedToSave.length; i += 200) {
        const chunk = mergedToSave.slice(i, i + 200);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const cleanDoc = sanitizeShortLinkDoc(item, uid, settings.baseDomain);
          const existed = links.some((l) => l.id === cleanDoc.id);
          if (existed) {
            batch.update(doc(db, 'links', cleanDoc.id), {
              slug: cleanDoc.slug,
              linkDomain: cleanDoc.linkDomain,
              baseUrl: cleanDoc.baseUrl,
              targetUrl: cleanDoc.targetUrl,
              title: cleanDoc.title,
              description: cleanDoc.description,
              platform: cleanDoc.platform,
              category: cleanDoc.category,
              delaySeconds: cleanDoc.delaySeconds,
              active: cleanDoc.active,
              utmSource: cleanDoc.utmSource,
              utmMedium: cleanDoc.utmMedium,
              utmCampaign: cleanDoc.utmCampaign,
              shopeeSubId: cleanDoc.shopeeSubId,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(doc(db, 'links', cleanDoc.id), {
              ...cleanDoc,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          const fullPath = getFullSlugPath(settings, cleanDoc.slug);
          if (fullPath) {
            const redirectId = slugToRedirectDocId(
              buildScopedRedirectKey(cleanDoc.linkDomain, fullPath)
            );
            batch.set(doc(db, 'redirects', redirectId), {
              linkId: cleanDoc.id,
              fullPath,
              targetUrl: cleanDoc.targetUrl,
              title: cleanDoc.title,
              delaySeconds: cleanDoc.delaySeconds,
              active: cleanDoc.active,
              ownerId: uid,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaReached(true);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'links');
      }
    }

    const nextLinks = Array.from(byKey.values());
    setLinks(nextLinks);
    saveLinks(nextLinks);
    if (workerUrl) {
      const d1Res = await syncBatchLinksToD1(workerUrl, user, mergedToSave, settings);
      showNotice(
        d1Res.ok
          ? `${imported.length} tautan digabungkan & langsung disinkronkan ke Cloudflare D1.`
          : `${imported.length} tautan digabungkan lokal, tapi gagal sync D1 (${d1Res.error}).`
      );
    } else {
      showNotice(`${imported.length} tautan berhasil digabungkan. Klik Unduh links.json untuk mempublikasikan.`);
    }
  };

  const handleSaveSettings = async (next: DomainSettings) => {
    if (!user) return;
    const uid = user.uid;
    const normalizedNext: DomainSettings = {
      ...next,
      baseDomain: sanitizeDomain(next.baseDomain),
      domains: normalizeDomainList(next.domains, next.baseDomain),
    };
    const prefixChanged = normalizedNext.pathPrefix !== settings.pathPrefix;

    try {
      const batch = writeBatch(db);
      const cleanSettingsDoc = sanitizeDomainSettingsDoc(normalizedNext, uid);
      batch.set(doc(db, 'settings', 'domain'), {
        ...cleanSettingsDoc,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'publicConfig', 'site'), {
        fallbackUrl: cleanSettingsDoc.rootFallbackUrl,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });

      if (prefixChanged) {
        for (const item of links.slice(0, 200)) {
          const itemDomain = getLinkDomain(item, settings);
          const oldPath = getFullSlugPath(settings, item.slug);
          const newPath = getFullSlugPath(normalizedNext, item.slug);
          if (oldPath && oldPath !== newPath) {
            batch.delete(
              doc(db, 'redirects', slugToRedirectDocId(buildScopedRedirectKey(itemDomain, oldPath)))
            );
            batch.delete(doc(db, 'redirects', slugToRedirectDocId(oldPath)));
          }
          if (newPath) {
            const cleanDoc = sanitizeShortLinkDoc(item, uid, normalizedNext.baseDomain);
            batch.set(
              doc(
                db,
                'redirects',
                slugToRedirectDocId(buildScopedRedirectKey(cleanDoc.linkDomain, newPath))
              ),
              {
                linkId: cleanDoc.id,
                fullPath: newPath,
                targetUrl: cleanDoc.targetUrl,
                title: cleanDoc.title,
                delaySeconds: cleanDoc.delaySeconds,
                active: cleanDoc.active,
                ownerId: uid,
                updatedAt: serverTimestamp(),
              }
            );
          }
        }
      }

      await batch.commit();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaReached(true);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'settings/domain');
      }
    }

    setSettings(normalizedNext);
    saveSettings(normalizedNext);
    if (workerUrl) {
      if (prefixChanged) {
        await syncAllLinksToD1(workerUrl, user, links, normalizedNext);
      } else {
        await syncConfigToD1(workerUrl, user, normalizedNext);
      }
      showNotice('Pengaturan domain disimpan & disinkronkan ke Cloudflare D1.');
    } else {
      showNotice('Pengaturan domain berhasil disimpan.');
    }
  };

  const handleSaveWorkerUrl = (nextUrl: string) => {
    const clean = normalizeWorkerUrl(nextUrl);
    setWorkerUrl(clean);
    saveWorkerUrl(clean);
  };

  const handleTestWorker = async (targetUrl: string) => {
    return testWorkerConnection(targetUrl, user);
  };

  const handleSyncAllToD1 = async (targetUrl: string) => {
    if (!user) return { ok: false, error: 'Belum login.' };
    return syncAllLinksToD1(targetUrl, user, links, settings);
  };

  const handleAddDomain = async (domainUrl: string): Promise<string | null> => {
    const clean = sanitizeDomain(domainUrl);
    const currentDomains = normalizeDomainList(settings.domains, settings.baseDomain);
    if (currentDomains.includes(clean)) {
      return clean;
    }
    if (currentDomains.length >= 25) {
      showNotice('Maksimal 25 domain dapat disimpan.');
      return null;
    }
    await handleSaveSettings({
      ...settings,
      domains: [...currentDomains, clean],
    });
    return clean;
  };

  const handleResetSampleData = async () => {
    if (!user) return;
    const uid = user.uid;

    try {
      const batch = writeBatch(db);
      for (const existingItem of links) {
        batch.delete(doc(db, 'links', existingItem.id));
        const oldPath = getFullSlugPath(settings, existingItem.slug);
        if (oldPath) {
          const itemDomain = getLinkDomain(existingItem, settings);
          batch.delete(
            doc(db, 'redirects', slugToRedirectDocId(buildScopedRedirectKey(itemDomain, oldPath)))
          );
          batch.delete(doc(db, 'redirects', slugToRedirectDocId(oldPath)));
        }
      }
      const cleanDefaultSettings = sanitizeDomainSettingsDoc(DEFAULT_SETTINGS, uid);
      batch.set(doc(db, 'settings', 'domain'), {
        ...cleanDefaultSettings,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'publicConfig', 'site'), {
        fallbackUrl: cleanDefaultSettings.rootFallbackUrl,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
      for (const sample of INITIAL_LINKS) {
        const cleanDoc = sanitizeShortLinkDoc(sample, uid, DEFAULT_SETTINGS.baseDomain);
        batch.set(doc(db, 'links', cleanDoc.id), {
          ...cleanDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const newPath = getFullSlugPath(DEFAULT_SETTINGS, cleanDoc.slug);
        if (newPath) {
          const redirectId = slugToRedirectDocId(
            buildScopedRedirectKey(cleanDoc.linkDomain, newPath)
          );
          batch.set(doc(db, 'redirects', redirectId), {
            linkId: cleanDoc.id,
            fullPath: newPath,
            targetUrl: cleanDoc.targetUrl,
            title: cleanDoc.title,
            delaySeconds: cleanDoc.delaySeconds,
            active: cleanDoc.active,
            ownerId: uid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaReached(true);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'links');
      }
    }

    setLinks(INITIAL_LINKS);
    setSettings(DEFAULT_SETTINGS);
    saveLinks(INITIAL_LINKS);
    saveSettings(DEFAULT_SETTINGS);
    setEditingLink(null);
    showNotice('Data contoh awal dan pengaturan domain dipulihkan.');
  };

  const handleQuickExportLinksJson = () => {
    const jsonContent = generateLinksJson(links, settings, { combineAllDomains: true });
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'links.json';
    a.click();
    URL.revokeObjectURL(url);
    showNotice('File links.json gabungan berhasil diunduh. Unggah ke root repo newscdn/newscdn.github.io.');
  };

  const handleQuickExportZip = async () => {
    setIsExporting(true);
    try {
      const defaultDomain = sanitizeDomain(settings.baseDomain);
      const defaultLinks = links.filter((l) => getLinkDomain(l, settings) === defaultDomain);
      const blob = await exportGitHubPagesZip(defaultLinks, settings, {
        combineAllDomains: defaultDomain === 'https://newscdn.github.io',
        workerUrl,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cleanHost = domainDisplay.replace(/[^a-z0-9.-]/gi, '-');
      a.download = `${cleanHost}-shortlinks.zip`;
      a.click();
      URL.revokeObjectURL(url);
      showNotice(`Paket ZIP untuk ${domainDisplay} berhasil diunduh.`);
    } finally {
      setIsExporting(false);
    }
  };

  // Tampilkan layar redirect cepat jika pengunjung membuka URL ?go=slug
  if (queryRedirectSlug && queryRedirectStatus !== 'idle') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="text-xs font-mono text-slate-500">{domainDisplay}</div>
          <h1 className="text-lg font-semibold text-slate-900">
            {queryRedirectStatus === 'loading'
              ? 'Mengalihkan ke halaman tujuan...'
              : 'Short link tidak ditemukan'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {queryRedirectStatus === 'loading'
              ? `Memeriksa tujuan untuk /${queryRedirectSlug}.`
              : `Tautan /${queryRedirectSlug} belum terdaftar atau sedang dinonaktifkan.`}
          </p>
          {queryRedirectStatus === 'not-found' && (
            <a
              href="/"
              className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Kembali ke Beranda
            </a>
          )}
        </div>
      </div>
    );
  }

  if (!authReady || !isOwnerAuthenticated) {
    return (
      <AuthGate
        authReady={authReady}
        user={user}
        isWrongAccount={Boolean(authReady && user && !isOwnerAuthenticated)}
        domainDisplay={domainDisplay}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        totalLinks={stats.total}
        activeCount={stats.active}
        domainDisplay={domainDisplay}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-mono text-slate-500 hidden sm:inline truncate">
                {domainDisplay}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">
                {VIEW_TITLES[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleQuickExportLinksJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh links.json</span>
            </button>

            <button
              type="button"
              onClick={handleQuickExportZip}
              disabled={isExporting}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Menyiapkan...' : 'Unduh Paket ZIP'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1200px] w-full mx-auto space-y-6">
          {quotaReached && (
            <div
              role="alert"
              className="bg-amber-50 border border-amber-300 text-amber-950 text-xs px-4 py-3 rounded-lg leading-relaxed"
            >
              <strong>Mode Offline Firestore (Kuota Harian Penuh):</strong>{' '}
              {workerUrl
                ? 'Jangan khawatir — Cloudflare Workers + D1 Anda tetap aktif sehingga setiap link baru yang Anda buat tetap langsung aktif secara real-time di semua domain tanpa kuota Firestore.'
                : 'Data yang tampil diambil dari penyimpanan browser lokal. Aktifkan Cloudflare Workers + D1 di menu Pengaturan Domain agar setiap link baru langsung aktif otomatis tanpa kuota Firestore.'}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg flex items-center justify-between gap-4"
            >
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-slate-300 hover:text-white text-xs"
              >
                Tutup
              </button>
            </div>
          )}

          {workspaceLoading && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-500">
              Menyinkronkan daftar short link dari database cloud...
            </div>
          )}

          {activeView === 'links' && (
            <>
              <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-4 sm:px-5">
                  <div className="text-xs text-slate-500">Total Short Link</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {stats.total}
                  </div>
                </div>
                <div className="p-4 sm:px-5">
                  <div className="text-xs text-slate-500">Status Aktif</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
                    {stats.active}
                  </div>
                </div>
                <div className="p-4 sm:px-5">
                  <div className="text-xs text-slate-500">Website & URL Umum</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-orange-600 mt-1">
                    {stats.general}
                  </div>
                </div>
                <div className="p-4 sm:px-5">
                  <div className="text-xs text-slate-500">E-Commerce / Lainnya</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {stats.marketplace}
                  </div>
                </div>
              </div>

              <LinkComposer
                settings={settings}
                existingLinks={links}
                editingLink={editingLink}
                onSave={handleSaveLink}
                onSaveBatch={handleSaveBatch}
                onAddDomain={handleAddDomain}
                onCancelEdit={() => setEditingLink(null)}
              />

              <LinkTable
                links={links}
                settings={settings}
                onEdit={(item) => {
                  setEditingLink(item);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onDelete={handleDeleteLink}
                onToggleActive={handleToggleActive}
                onOpenQr={(item) => setQrLink(item)}
                onTestRedirect={(item) => {
                  setPreviewLinkId(item.id);
                  setActiveView('preview');
                }}
              />
            </>
          )}

          {activeView === 'export' && (
            <ExportView
              links={links}
              settings={settings}
              workerUrl={workerUrl}
              onImportLinks={handleImportLinks}
            />
          )}

          {activeView === 'preview' && (
            <PreviewRedirectView
              links={links}
              settings={settings}
              selectedLinkId={previewLinkId}
              onSelectLink={(id) => setPreviewLinkId(id)}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              settings={settings}
              userEmail={user?.email || ''}
              workerUrl={workerUrl}
              totalLinks={links.length}
              onSaveWorkerUrl={handleSaveWorkerUrl}
              onTestWorker={handleTestWorker}
              onSyncAllToD1={handleSyncAllToD1}
              onSaveSettings={handleSaveSettings}
              onResetSampleData={handleResetSampleData}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      <QrModal link={qrLink} settings={settings} onClose={() => setQrLink(null)} />
    </div>
  );
}
