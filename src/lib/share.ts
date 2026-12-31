import type {AppTab, SetlistItem, SharedSetlistPayload} from './types';

const TAB_TO_SLUG: Record<Exclude<AppTab, 'home' | 'admin'>, string> = {
  repertoire: 'repertorio',
  setlists: 'scalette',
  favorites: 'preferiti',
  tuner: 'accordatore',
  settings: 'impostazioni',
};

const SLUG_TO_TAB: Record<string, AppTab> = {
  home: 'home',
  repertorio: 'repertoire',
  repertoire: 'repertoire',
  canti: 'repertoire',
  scalette: 'setlists',
  setlists: 'setlists',
  preferiti: 'favorites',
  favorites: 'favorites',
  accordatore: 'tuner',
  tuner: 'tuner',
  impostazioni: 'settings',
  opzioni: 'settings',
  settings: 'settings',
  collaboratori: 'admin',
  admin: 'admin',
};

type CompactSetlistItemV1 = string | [string, number] | [string, number, string];

interface CompactSetlistV1 {
  v: 1;
  t: string;
  n?: string;
  i: CompactSetlistItemV1[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(token: string): Uint8Array | null {
  const cleaned = token.trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return null;
  }
  const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function sanitizeSharedSetlist(
  title: unknown,
  notes: unknown,
  rawItems: unknown[],
): SharedSetlistPayload | null {
  const cleanTitle =
    typeof title === 'string' && title.trim()
      ? title.trim().slice(0, 120)
      : 'Scaletta comunitaria';
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 1000) : '';
  const items: SetlistItem[] = [];

  for (const entry of rawItems.slice(0, 60)) {
    if (typeof entry === 'string') {
      const songId = entry.trim().slice(0, 128);
      if (songId) items.push({songId, note: '', transpose: 0});
    } else if (Array.isArray(entry) && typeof entry[0] === 'string') {
      const songId = entry[0].trim().slice(0, 128);
      if (!songId) continue;
      const rawT = typeof entry[1] === 'number' && Number.isFinite(entry[1]) ? entry[1] : 0;
      const transpose = Math.max(-12, Math.min(12, Math.round(rawT)));
      const note = typeof entry[2] === 'string' ? entry[2].trim().slice(0, 500) : '';
      items.push({songId, note, transpose});
    } else if (entry && typeof entry === 'object' && 'songId' in entry) {
      const obj = entry as {songId?: unknown; note?: unknown; transpose?: unknown};
      const songId = typeof obj.songId === 'string' ? obj.songId.trim().slice(0, 128) : '';
      if (!songId) continue;
      const rawT =
        typeof obj.transpose === 'number' && Number.isFinite(obj.transpose) ? obj.transpose : 0;
      const transpose = Math.max(-12, Math.min(12, Math.round(rawT)));
      const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, 500) : '';
      items.push({songId, note, transpose});
    }
  }

  if (items.length === 0) return null;
  return {title: cleanTitle, notes: cleanNotes, items};
}

/**
 * Encodes a setlist into a compact, URL-safe self-contained token (0 Firestore quota, works offline).
 */
export function encodeSetlistPayload(setlist: {
  title: string;
  notes?: string;
  items: SetlistItem[];
}): string {
  const title = (setlist.title || '').trim().slice(0, 120) || 'Scaletta comunitaria';
  const notes = (setlist.notes || '').trim().slice(0, 1000);
  const compactItems: CompactSetlistItemV1[] = setlist.items.slice(0, 60).map((it) => {
    const id = it.songId.trim().slice(0, 128);
    const transpose = Math.max(-12, Math.min(12, Math.round(it.transpose || 0)));
    const note = (it.note || '').trim().slice(0, 500);
    if (note) return [id, transpose, note];
    if (transpose !== 0) return [id, transpose];
    return id;
  });

  const payload: CompactSetlistV1 = {
    v: 1,
    t: title,
    ...(notes ? {n: notes} : {}),
    i: compactItems,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(bytes);
}

/**
 * Decodes a self-contained Base64URL setlist token back into a validated SharedSetlistPayload.
 */
export function decodeSetlistPayload(token: string): SharedSetlistPayload | null {
  if (!token || token.length > 24000) return null;
  const bytes = base64UrlToBytes(token);
  if (!bytes) return null;
  try {
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<CompactSetlistV1> & {
      title?: unknown;
      notes?: unknown;
      items?: unknown[];
    };
    if (!parsed || typeof parsed !== 'object') return null;
    if (Array.isArray(parsed.i)) {
      return sanitizeSharedSetlist(parsed.t, parsed.n, parsed.i);
    }
    if (Array.isArray(parsed.items)) {
      return sanitizeSharedSetlist(parsed.title, parsed.notes, parsed.items);
    }
    return null;
  } catch {
    return null;
  }
}

export function buildSetlistShareUrl(setlist: {
  title: string;
  notes?: string;
  items: SetlistItem[];
}): string {
  const encoded = encodeSetlistPayload(setlist);
  if (typeof window === 'undefined') {
    return `/?scalettaData=${encoded}`;
  }
  const url = new URL(window.location.href);
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  url.searchParams.set('scalettaData', encoded);
  return url.toString();
}

export interface ParsedSetlistLink {
  payload?: SharedSetlistPayload;
  cloudShareId?: string;
}

export function parseSetlistLinkFromSearch(search: string): ParsedSetlistLink | null {
  const params = new URLSearchParams(search);

  const rawData = (params.get('scalettaData') || params.get('sd') || '').trim();
  if (rawData) {
    const payload = decodeSetlistPayload(rawData);
    if (payload) return {payload};
  }

  const cloudShareId = (params.get('scaletta') || '').trim();
  if (cloudShareId && /^[a-zA-Z0-9_-]{1,128}$/.test(cloudShareId)) {
    return {cloudShareId};
  }

  // PWA Web Share Target fallback (?url=... or ?text=... containing a setlist link)
  const sharedTargetUrl = params.get('url') || '';
  const sharedTargetText = params.get('text') || '';
  if (sharedTargetUrl || sharedTargetText) {
    const combined = `${sharedTargetUrl} ${sharedTargetText}`.trim();
    const extracted = parseSharedSetlistFromUrlOrText(combined, false);
    if (extracted) return extracted;
  }

  return null;
}

/**
 * Extracts a shared setlist from a full URL, query string, pasted WhatsApp/Telegram message,
 * or raw encoded token so users can open shared setlists directly inside the app.
 */
export function parseSharedSetlistFromUrlOrText(
  input: string,
  allowRawToken = true,
): ParsedSetlistLink | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. Check any http(s) URLs embedded in pasted message text
  const urlMatches = trimmed.match(/https?:\/\/[^\s<>"']+/gi) || [];
  for (const candidate of urlMatches) {
    try {
      const cleaned = candidate.replace(/[),.;!?]+$/, '');
      const parsedUrl = new URL(cleaned);
      const fromQuery = parseSetlistLinkFromSearch(parsedUrl.search);
      if (fromQuery) return fromQuery;
      if (parsedUrl.hash.includes('scaletta')) {
        const hashSearch = parsedUrl.hash.slice(parsedUrl.hash.indexOf('?'));
        const fromHash = parseSetlistLinkFromSearch(hashSearch);
        if (fromHash) return fromHash;
      }
    } catch {
      // Ignore malformed candidate URLs
    }
  }

  // 2. Relative query string (?scalettaData=... or ?scaletta=...)
  if (trimmed.includes('scalettaData=') || trimmed.includes('scaletta=')) {
    const qIdx = trimmed.indexOf('?');
    const queryStr = qIdx >= 0 ? trimmed.slice(qIdx) : `?${trimmed}`;
    const fromQuery = parseSetlistLinkFromSearch(queryStr);
    if (fromQuery) return fromQuery;
  }

  // 3. Raw encoded token pasted directly
  if (allowRawToken) {
    const decoded = decodeSetlistPayload(trimmed);
    if (decoded) return {payload: decoded};
  }

  return null;
}

export function parseTabFromSearch(search: string): AppTab | null {
  if (parseSetlistLinkFromSearch(search)) {
    return 'setlists';
  }
  const params = new URLSearchParams(search);
  const area = (params.get('area') || '').toLowerCase();
  if (area === 'collaboratori' || area === 'admin' || params.get('collaboratori') === '1') {
    return 'admin';
  }
  const sezione = (params.get('sezione') || params.get('tab') || '').toLowerCase();
  if (sezione && SLUG_TO_TAB[sezione]) {
    return SLUG_TO_TAB[sezione];
  }
  return null;
}

export function parseSongLinkFromSearch(
  search: string,
): {songId: string; transpose?: number} | null {
  const params = new URLSearchParams(search);
  const rawSong = (params.get('canto') || params.get('song') || '').trim();
  if (!rawSong) return null;
  const rawT = params.get('t');
  let transpose: number | undefined;
  if (rawT !== null && rawT.trim() !== '') {
    const parsed = Number(rawT);
    if (Number.isInteger(parsed) && parsed >= -11 && parsed <= 11) {
      transpose = parsed;
    }
  }
  return {songId: rawSong, transpose};
}

export function buildSongShareUrl(songId: string, semitones = 0): string {
  if (typeof window === 'undefined') {
    return `/?canto=${encodeURIComponent(songId)}${semitones ? `&t=${semitones}` : ''}`;
  }
  const url = new URL(window.location.href);
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  url.searchParams.set('canto', songId);
  if (semitones !== 0) {
    url.searchParams.set('t', String(semitones));
  }
  return url.toString();
}

export function buildTabShareUrl(tab: AppTab): string {
  if (typeof window === 'undefined') {
    if (tab === 'home') return '/';
    if (tab === 'admin') return '/?area=collaboratori';
    return `/?sezione=${TAB_TO_SLUG[tab]}`;
  }
  const url = new URL(window.location.href);
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  if (tab === 'admin') {
    url.searchParams.set('area', 'collaboratori');
  } else if (tab !== 'home') {
    url.searchParams.set('sezione', TAB_TO_SLUG[tab]);
  }
  return url.toString();
}

export function getTabShareMeta(tab: AppTab): {title: string; text: string} {
  switch (tab) {
    case 'repertoire':
      return {
        title: 'Repertorio — Il popolo canta',
        text: 'Sfoglia i canti del canzoniere comunitario Il popolo canta:',
      };
    case 'setlists':
      return {
        title: 'Scalette — Il popolo canta',
        text: 'Prepara e consulta le scalette su Il popolo canta:',
      };
    case 'favorites':
      return {
        title: 'Preferiti — Il popolo canta',
        text: 'Apri il canzoniere comunitario Il popolo canta:',
      };
    case 'tuner':
      return {
        title: 'Accordatore — Il popolo canta',
        text: 'Usa l’accordatore integrato di Il popolo canta:',
      };
    case 'settings':
      return {
        title: 'Impostazioni — Il popolo canta',
        text: 'Apri il canzoniere comunitario Il popolo canta:',
      };
    case 'admin':
      return {
        title: 'Area Collaboratori — Il popolo canta',
        text: 'Accedi all’Area Collaboratori del canzoniere Il popolo canta:',
      };
    default:
      return {
        title: 'Il popolo canta',
        text: 'Canzoniere digitale comunitario — Centro Culturale Pier Giorgio Frassati di Brescia:',
      };
  }
}

export type ShareLinkOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export async function copyTextToClipboard(value: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback below
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

/**
 * Shares a page/song URL outside the app using the classic native OS share sheet
 * (`navigator.share`) when available, falling back cleanly to copying the link.
 */
export async function sharePageLink(payload: {
  title: string;
  text: string;
  url: string;
}): Promise<ShareLinkOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard fallback when native share is blocked (e.g. iframe / desktop policy)
    }
  }

  const copied = await copyTextToClipboard(payload.url);
  return copied ? 'copied' : 'failed';
}
