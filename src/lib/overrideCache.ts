import {
  clearLegacyCachedOverrides,
  loadCachedOverrides,
  saveCachedOverrides,
} from './storage';
import type {SongOverride} from './types';

const DB_NAME = 'il_popolo_canta_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'repertoire';
const OVERRIDES_KEY = 'cloud_overrides';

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

function readFromDb(db: IDBDatabase): Promise<Record<string, SongOverride> | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(OVERRIDES_KEY);
      req.onsuccess = () => {
        const value = req.result;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          resolve(value as Record<string, SongOverride>);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeToDb(db: IDBDatabase, overrides: Record<string, SongOverride>): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(overrides, OVERRIDES_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Loads cached cloud song overrides from IndexedDB (high capacity, no 5 MB localStorage cap).
 * Automatically migrates any legacy localStorage overrides on first run and frees localStorage.
 */
export async function loadOverridesFromIndexedDb(): Promise<Record<string, SongOverride>> {
  const db = await openCacheDb();
  if (!db) {
    return loadCachedOverrides();
  }

  try {
    const stored = await readFromDb(db);
    if (stored && Object.keys(stored).length > 0) {
      clearLegacyCachedOverrides();
      return stored;
    }

    // One-time migration from legacy localStorage cache
    const legacy = loadCachedOverrides();
    if (Object.keys(legacy).length > 0) {
      const migrated = await writeToDb(db, legacy);
      if (migrated) {
        clearLegacyCachedOverrides();
      }
      return legacy;
    }

    return stored || {};
  } finally {
    db.close();
  }
}

/**
 * Persists the complete cloud song overrides map into IndexedDB.
 * Falls back to localStorage only if IndexedDB is unavailable in the browser context.
 */
export async function saveOverridesToIndexedDb(
  overrides: Record<string, SongOverride>,
): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) {
    saveCachedOverrides(overrides);
    return false;
  }

  try {
    const saved = await writeToDb(db, overrides);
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
