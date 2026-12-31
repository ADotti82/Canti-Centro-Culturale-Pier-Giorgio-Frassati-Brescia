import {
  clearLegacyCachedOverrides,
  loadCachedOverrides,
  saveCachedOverrides,
} from './storage';
import type {RepertoireMeta, SongOverride} from './types';

const DB_NAME = 'il_popolo_canta_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'repertoire';
const OVERRIDES_KEY = 'cloud_overrides';
const SYNC_STATE_KEY = 'cloud_sync_state';
const META_KEY = 'repertoire_meta';

export interface CloudSyncState {
  hasFullBaseline: boolean;
  lastDocUpdatedAtSeconds: number | null;
  lastDocUpdatedAtNanoseconds: number | null;
  lastSuccessfulSyncAtMs: number | null;
}

export interface IndexedDbSyncSnapshot {
  overrides: Record<string, SongOverride>;
  syncState: CloudSyncState | null;
  meta: RepertoireMeta | null;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readKeyFromDb<T>(db: IDBDatabase, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const value = req.result;
        resolve(value !== undefined && value !== null ? (value as T) : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeEntriesToDb(
  db: IDBDatabase,
  entries: Array<[string, unknown]>,
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const [key, value] of entries) {
        if (value === undefined) continue;
        store.put(value, key);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function isValidOverridesMap(value: unknown): value is Record<string, SongOverride> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isValidSyncState(value: unknown): value is CloudSyncState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<CloudSyncState>;
  return typeof candidate.hasFullBaseline === 'boolean';
}

function isValidMeta(value: unknown): value is RepertoireMeta {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<RepertoireMeta>;
  return typeof candidate.version === 'number' && typeof candidate.versionLabel === 'string';
}

/**
 * Loads overrides, incremental sync cursor metadata, and cached repertoire meta from IndexedDB.
 * Automatically migrates any legacy localStorage overrides on first run.
 */
export async function loadSyncCacheFromIndexedDb(): Promise<IndexedDbSyncSnapshot> {
  const db = await openCacheDb();
  if (!db) {
    return {
      overrides: loadCachedOverrides(),
      syncState: null,
      meta: null,
    };
  }

  try {
    const [rawOverrides, rawSyncState, rawMeta] = await Promise.all([
      readKeyFromDb<unknown>(db, OVERRIDES_KEY),
      readKeyFromDb<unknown>(db, SYNC_STATE_KEY),
      readKeyFromDb<unknown>(db, META_KEY),
    ]);

    const syncState = isValidSyncState(rawSyncState) ? rawSyncState : null;
    const meta = isValidMeta(rawMeta) ? rawMeta : null;

    if (isValidOverridesMap(rawOverrides) && Object.keys(rawOverrides).length > 0) {
      clearLegacyCachedOverrides();
      return {overrides: rawOverrides, syncState, meta};
    }

    const legacy = loadCachedOverrides();
    if (Object.keys(legacy).length > 0) {
      const migrated = await writeEntriesToDb(db, [[OVERRIDES_KEY, legacy]]);
      if (migrated) {
        clearLegacyCachedOverrides();
      }
      return {overrides: legacy, syncState, meta};
    }

    return {
      overrides: isValidOverridesMap(rawOverrides) ? rawOverrides : {},
      syncState,
      meta,
    };
  } finally {
    db.close();
  }
}

/**
 * Persists overrides together with incremental sync state (and optional repertoire meta) in IndexedDB.
 */
export async function saveSyncCacheToIndexedDb(
  overrides: Record<string, SongOverride>,
  syncState: CloudSyncState | null,
  meta?: RepertoireMeta | null,
): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) {
    saveCachedOverrides(overrides);
    return false;
  }

  try {
    const entries: Array<[string, unknown]> = [[OVERRIDES_KEY, overrides]];
    if (syncState) {
      entries.push([SYNC_STATE_KEY, syncState]);
    }
    if (meta) {
      entries.push([META_KEY, meta]);
    }
    const saved = await writeEntriesToDb(db, entries);
    if (saved) {
      clearLegacyCachedOverrides();
    } else {
      saveCachedOverrides(overrides);
    }
    return saved;
  } finally {
    db.close();
  }
}

export async function saveRepertoireMetaToIndexedDb(meta: RepertoireMeta): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) return false;
  try {
    return await writeEntriesToDb(db, [[META_KEY, meta]]);
  } finally {
    db.close();
  }
}

/**
 * Loads cached cloud song overrides from IndexedDB (high capacity, no 5 MB localStorage cap).
 */
export async function loadOverridesFromIndexedDb(): Promise<Record<string, SongOverride>> {
  const snapshot = await loadSyncCacheFromIndexedDb();
  return snapshot.overrides;
}

/**
 * Persists the complete cloud song overrides map into IndexedDB without altering sync cursor metadata.
 */
export async function saveOverridesToIndexedDb(
  overrides: Record<string, SongOverride>,
): Promise<boolean> {
  return saveSyncCacheToIndexedDb(overrides, null);
}
