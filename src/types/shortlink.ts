export type PlatformType =
  | 'shopee'
  | 'tokopedia'
  | 'tiktok'
  | 'lazada'
  | 'blibli'
  | 'custom';

export type RedirectMode = 'folder-200' | '404-router' | 'query-param';

export interface ShortLinkItem {
  id: string;
  slug: string;
  linkDomain?: string;
  baseUrl: string;
  targetUrl: string;
  title: string;
  description: string;
  platform: PlatformType;
  category: string;
  delaySeconds: number;
  active: boolean;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  shopeeSubId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DomainSettings {
  baseDomain: string;
  domains: string[];
  pathPrefix: string;
  preferredMode: RedirectMode;
  rootFallbackUrl: string;
  brandName: string;
  defaultDelaySeconds: number;
  defaultSlugSuffix: string;
  showPublicDirectoryOnRoot: boolean;
}

export type ActiveView = 'links' | 'export' | 'preview' | 'settings';
