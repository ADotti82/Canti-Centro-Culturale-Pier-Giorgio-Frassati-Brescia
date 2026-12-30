import type {DisplaySettings, Setlist, SongOverride, TunerSettings} from './types';

const KEYS = {
  SETTINGS: 'cdc_display_settings_v2',
  FAVORITES: 'cdc_favorites_v1',
  RECENTS: 'cdc_recents_v1',
  SETLISTS: 'cdc_setlists_v1',
  TRANSPOSITIONS: 'cdc_transpositions_v1',
  CLOUD_OVERRIDES: 'cdc_cloud_overrides_v1',
  CLOUD_META: 'cdc_cloud_meta_v1',
  TUNER: 'cdc_tuner_settings_v1',
} as const;

export const DEFAULT_SETTINGS: DisplaySettings = {
  showChords: true,
  showPage: false,
  showAuthor: true,
  showCategory: true,
  showLanguage: true,
  showKey: true,
  showTranslation: true,
  fontSize: 17,
  lineSpacing: 'normal',
  theme: 'system',
  accidentalPreference: 'auto',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}

export function loadSettings(): DisplaySettings {
  return {...DEFAULT_SETTINGS, ...safeRead<Partial<DisplaySettings>>(KEYS.SETTINGS, {})};
}

export function saveSettings(settings: DisplaySettings): void {
  safeWrite(KEYS.SETTINGS, settings);
}

export function loadFavorites(): string[] {
  const list = safeRead<unknown>(KEYS.FAVORITES, []);
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
}

export function saveFavorites(ids: string[]): void {
  safeWrite(KEYS.FAVORITES, ids);
}

export function loadRecents(): string[] {
  const list = safeRead<unknown>(KEYS.RECENTS, []);
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
}

export function saveRecents(ids: string[]): void {
  safeWrite(KEYS.RECENTS, ids.slice(0, 20));
}

export function loadSetlists(): Setlist[] {
  const list = safeRead<unknown>(KEYS.SETLISTS, []);
  return Array.isArray(list) ? (list as Setlist[]) : [];
}

export function saveSetlists(setlists: Setlist[]): void {
  safeWrite(KEYS.SETLISTS, setlists);
}

export function loadTranspositions(): Record<string, number> {
  return safeRead<Record<string, number>>(KEYS.TRANSPOSITIONS, {});
}

export function saveTranspositions(map: Record<string, number>): void {
  safeWrite(KEYS.TRANSPOSITIONS, map);
}

export function loadCachedOverrides(): Record<string, SongOverride> {
  return safeRead<Record<string, SongOverride>>(KEYS.CLOUD_OVERRIDES, {});
}

export function saveCachedOverrides(overrides: Record<string, SongOverride>): void {
  safeWrite(KEYS.CLOUD_OVERRIDES, overrides);
}

export function clearLegacyCachedOverrides(): void {
  try {
    localStorage.removeItem(KEYS.CLOUD_OVERRIDES);
  } catch {
    // Ignore storage access errors
  }
}

export const DEFAULT_TUNER_SETTINGS: TunerSettings = {
  notation: 'it',
  mode: 'guitar',
  referenceA4: 440,
  guitarTuningId: 'standard',
};

export function loadTunerSettings(): TunerSettings {
  return {...DEFAULT_TUNER_SETTINGS, ...safeRead<Partial<TunerSettings>>(KEYS.TUNER, {})};
}

export function saveTunerSettings(settings: TunerSettings): void {
  safeWrite(KEYS.TUNER, settings);
}
