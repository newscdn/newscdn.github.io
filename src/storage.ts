import { DEFAULT_SETTINGS, INITIAL_LINKS } from '../data/defaultData';
import { DomainSettings, ShortLinkItem } from '../types/shortlink';

const LINKS_STORAGE_KEY = 'newscdn_shortlinks_v1';
const SETTINGS_STORAGE_KEY = 'newscdn_domain_settings_v1';

export function loadLinks(): ShortLinkItem[] {
  try {
    const raw = localStorage.getItem(LINKS_STORAGE_KEY);
    if (!raw) return INITIAL_LINKS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_LINKS;
    return parsed;
  } catch {
    return INITIAL_LINKS;
  }
}

export function saveLinks(links: ShortLinkItem[]): void {
  try {
    localStorage.setItem(LINKS_STORAGE_KEY, JSON.stringify(links));
  } catch {
    // Abaikan jika penyimpanan penuh atau diblokir
  }
}

export function loadSettings(): DomainSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: DomainSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Abaikan jika penyimpanan penuh atau diblokir
  }
}
