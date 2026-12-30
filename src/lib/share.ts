import type {AppTab} from './types';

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

export function parseTabFromSearch(search: string): AppTab | null {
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
