import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, User, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { DomainSettings, PlatformType, RedirectMode, ShortLinkItem } from './types/shortlink';
import { normalizeDomainList, sanitizeDomain, sanitizeSlug } from './utils/urlHelpers';

const OWNER_EMAIL_SHA256 =
  '45f1e7fd26b045ef99177d109049603b7d4a3b901dd676bbc116cfb2abf81fb5';

export async function checkIsOwnerAccount(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified || !user.email) return false;
  const normalized = user.email.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hashHex === OWNER_EMAIL_SHA256;
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { firebaseConfig };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isQuotaExceededError(error: unknown): boolean {
  const text = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  return (
    code === 'resource-exhausted' ||
    text.includes('resource-exhausted') ||
    text.includes('resource_exhausted') ||
    text.includes('quota exceeded')
  );
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();

export function slugToRedirectDocId(fullPath: string): string {
  const normalized = fullPath.toLowerCase().replace(/^\/+|\/+$/g, '');
  const bytes = new TextEncoder().encode(normalized);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '').slice(0, 128);
}

export function buildScopedRedirectKey(domainUrl: string, fullPath: string): string {
  const cleanFullPath = fullPath.toLowerCase().replace(/^\/+|\/+$/g, '');
  try {
    const parsed = new URL(sanitizeDomain(domainUrl));
    return `${parsed.hostname.toLowerCase()}/${cleanFullPath}`;
  } catch {
    return cleanFullPath;
  }
}

const VALID_PLATFORMS: PlatformType[] = [
  'shopee',
  'tokopedia',
  'tiktok',
  'lazada',
  'blibli',
  'custom',
];

const VALID_MODES: RedirectMode[] = ['folder-200', '404-router', 'query-param'];

export function sanitizeShortLinkDoc(
  item: ShortLinkItem,
  ownerId: string,
  fallbackDomain = 'https://newscdn.github.io'
) {
  const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `lnk-${Date.now()}`;
  const cleanSlug = sanitizeSlug(item.slug).slice(0, 160) || `link-${Date.now()}`;
  const cleanDomain = sanitizeDomain(item.linkDomain || fallbackDomain).slice(0, 255);
  const safeLinkDomain = /^https?:\/\/.+/.test(cleanDomain)
    ? cleanDomain
    : 'https://newscdn.github.io';
  const cleanBase = /^https?:\/\/.+/.test(item.baseUrl.trim())
    ? item.baseUrl.trim().slice(0, 2048)
    : 'https://example.com';
  const cleanTarget = /^https?:\/\/.+/.test(item.targetUrl.trim())
    ? item.targetUrl.trim().slice(0, 2048)
    : cleanBase;
  const platform: PlatformType = VALID_PLATFORMS.includes(item.platform) ? item.platform : 'custom';

  return {
    id: safeId,
    slug: cleanSlug,
    linkDomain: safeLinkDomain,
    baseUrl: cleanBase,
    targetUrl: cleanTarget,
    title: (item.title || cleanSlug).trim().slice(0, 200),
    description: (item.description || '').trim().slice(0, 500),
    platform,
    category: (item.category || 'Umum').trim().slice(0, 60),
    delaySeconds: Math.max(0, Math.min(10, Math.round(Number(item.delaySeconds) || 0))),
    active: Boolean(item.active),
    utmSource: (item.utmSource || '').trim().slice(0, 100),
    utmMedium: (item.utmMedium || '').trim().slice(0, 100),
    utmCampaign: (item.utmCampaign || '').trim().slice(0, 100),
    shopeeSubId: (item.shopeeSubId || '').trim().slice(0, 100),
    ownerId,
  };
}

export function sanitizeDomainSettingsDoc(settings: DomainSettings, ownerId: string) {
  const cleanBase = sanitizeDomain(settings.baseDomain).slice(0, 255);
  const safeBase = /^https?:\/\/.+/.test(cleanBase) ? cleanBase : 'https://newscdn.github.io';
  const cleanDomains = normalizeDomainList(settings.domains, safeBase).map((d) =>
    d.slice(0, 255)
  );
  const cleanFallback = settings.rootFallbackUrl.trim().slice(0, 2048);
  const preferredMode: RedirectMode = VALID_MODES.includes(settings.preferredMode)
    ? settings.preferredMode
    : 'folder-200';

  return {
    baseDomain: safeBase,
    domains: cleanDomains,
    pathPrefix: sanitizeSlug(settings.pathPrefix).slice(0, 64),
    preferredMode,
    rootFallbackUrl: /^https?:\/\/.+/.test(cleanFallback) ? cleanFallback : '',
    brandName: (settings.brandName || 'NewsCDN').trim().slice(0, 100) || 'NewsCDN',
    defaultDelaySeconds: Math.max(
      0,
      Math.min(10, Math.round(Number(settings.defaultDelaySeconds) || 0))
    ),
    defaultSlugSuffix: (settings.defaultSlugSuffix || '').trim().slice(0, 24),
    showPublicDirectoryOnRoot: Boolean(settings.showPublicDirectoryOnRoot),
    ownerId,
  };
}
