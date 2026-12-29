import rawRepertoireData from '../data/canti_puliti.json';
import {detectSongKey} from './chords';
import type {EnrichedSong, RawSong, RepertoireFile, SongLine, SongOverride} from './types';

export const BASE_REPERTOIRE: RepertoireFile = rawRepertoireData as RepertoireFile;

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifySongId(title: string, page?: number): string {
  const base = normalizeText(title)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (base) return base;
  return `canto-${page ?? Date.now()}`;
}

export function isRefrainLine(lyric: string): boolean {
  return /^\s*(rit\.|ritornello|coro|ref\.)\b/i.test(lyric);
}

/**
 * Non-destructive language heuristic for repertoire filtering.
 * Never mutates the original JSON song object.
 */
export function detectLanguage(song: RawSong): string {
  if (song.language && song.language.trim()) {
    return song.language.trim();
  }
  const sampleLines = song.lines.slice(0, Math.min(10, song.lines.length)).map((l) => l.lyric).join(' ');
  const text = ` ${song.title} ${sampleLines} `.toLowerCase();

  const countMatches = (re: RegExp) => (text.match(re) || []).length;

  const latinScore = countMatches(
    /\b(dominus|domine|deus|christe|jesu|spiritus|sanctus|gloria|excelsis|saecula|saeculorum|coeli|caritas|mater|dolorosa|devote|dulcis|veni|creator|rorate|victimae|paschali|laudate|magnificat|misere|nobis|kyrie|eleison|in\s+te|tuam|tuae)\b/g,
  );
  const englishScore = countMatches(
    /\b(the|and|you|your|my|we|are|with|from|that|this|what|looking|for|lord|father|children|forever|young|world|heart|sing|sings|know|have|still|found|cannot|will|shine|light)\b/g,
  );
  const spanishScore = countMatches(
    /\b(señor|dios|gracias|corazón|eres|contigo|camino|porque|quiero|vida|amar|cantar|pueblo|todos|nosotros|nuestro|hermano|luz)\b/g,
  );
  const frenchScore = countMatches(
    /\b(seigneur|dieu|merci|avec|nous|vous|notre|cœur|amour|toujours|chante|lumière|dans|pour|est|les|des)\b/g,
  );
  const italianScore = countMatches(
    /\b(signore|dio|che|con|per|nel|nella|del|della|dei|degli|sono|siamo|tuo|tua|tuoi|mio|mia|nostro|cuore|amore|luce|vita|terra|cielo|canta|cantiamo|loda|grazie|pace|giorno|notte|strada|chiesa|padre|figlio|spirito|beato|quando|sempre|tutto|tutti)\b/g,
  );

  if (latinScore >= 3 && latinScore >= italianScore) return 'Latino';
  if (englishScore >= 4 && englishScore > italianScore) return 'Inglese';
  if (spanishScore >= 4 && spanishScore > italianScore + 1) return 'Spagnolo';
  if (frenchScore >= 4 && frenchScore > italianScore + 1) return 'Francese';
  return 'Italiano';
}

/**
 * In the original songbook JSON, several foreign-language songs include an Italian
 * translation paragraph at the end of `lines` (with empty chords and Italian prose).
 * We identify the starting line index non-destructively so users can toggle
 * "Mostra/nascondi traduzione" without altering the underlying JSON lines.
 */
function detectTranslationStartIndex(song: RawSong, language: string): number | null {
  if (language === 'Italiano' || song.lines.length < 4) return null;

  const italianMarker = /\b(possa|signore|dio|tutti|tuoi|sogni|mondo|voce|canta|vita|cosa|posso|casa|famiglia|cose|vedo|fanno|ridere|piangere|ancora|trovato|cercando|perché|sempre|cuore|amore|figli|bambino|nostro|giorno|luce|pace|terra|cielo)\b/gi;

  // Scan from the end backwards to locate a contiguous Italian translation tail without chords
  let startIdx: number | null = null;
  for (let i = song.lines.length - 1; i >= Math.floor(song.lines.length * 0.45); i--) {
    const line = song.lines[i];
    if (line.chord && line.chord.trim().length > 0) {
      break;
    }
    const lyric = (line.lyric || '').trim();
    if (!lyric) continue;
    const matches = lyric.match(italianMarker) || [];
    const looksLikeProseTranslation =
      (lyric.length >= 65 && matches.length >= 2) ||
      /^traduzione\b/i.test(lyric) ||
      (matches.length >= 3 && /[.!?]/.test(lyric));

    if (looksLikeProseTranslation) {
      startIdx = i;
    } else if (startIdx !== null) {
      break;
    }
  }
  return startIdx;
}

function findSongWarnings(song: RawSong, allWarnings: string[]): string[] {
  const normTitle = normalizeText(song.title);
  const pageTag = `(p. ${song.page})`;
  return allWarnings.filter((w) => {
    const normW = normalizeText(w);
    return w.includes(pageTag) || (normTitle.length >= 4 && normW.includes(normTitle));
  });
}

export function enrichSong(
  song: RawSong,
  warningsPool: string[],
  flags: {isModified: boolean; isCustom: boolean},
): EnrichedSong {
  const detectedKey = song.key && song.key.trim() ? song.key.trim() : detectSongKey(song.lines);
  const detectedLanguage = detectLanguage(song);
  const hasChords = song.lines.some((l) => Boolean(l.chord && l.chord.trim()));
  const translationStartIndex = song.translation
    ? null
    : detectTranslationStartIndex(song, detectedLanguage);
  const warnings = findSongWarnings(song, warningsPool);

  return {
    ...song,
    detectedKey,
    detectedLanguage,
    hasChords,
    translationStartIndex,
    explicitTranslation: song.translation && song.translation.trim() ? song.translation.trim() : null,
    warnings,
    isModified: flags.isModified,
    isCustom: flags.isCustom,
    searchNormalized: {
      title: normalizeText(song.title),
      authors: normalizeText((song.authors || []).join(' ')),
      lyrics: normalizeText((song.lines || []).map((l) => l.lyric).join(' ')),
      pageStr: String(song.page),
      category: normalizeText(song.category || ''),
    },
  };
}

export function buildMergedRepertoire(
  baseFile: RepertoireFile,
  overrides: Record<string, SongOverride>,
): EnrichedSong[] {
  const baseIds = new Set<string>();
  const result: EnrichedSong[] = [];

  for (const baseSong of baseFile.songs) {
    baseIds.add(baseSong.id);
    const override = overrides[baseSong.id];
    if (override?.deleted) {
      continue;
    }
    const merged: RawSong = override
      ? {
          id: baseSong.id,
          title: override.title,
          authors: override.authors,
          page: override.page,
          lines: override.lines,
          ...(override.category ? {category: override.category} : {}),
          ...(override.language ? {language: override.language} : {}),
          ...(override.key ? {key: override.key} : {}),
          ...(override.translation ? {translation: override.translation} : {}),
          ...(override.notes ? {notes: override.notes} : {}),
        }
      : baseSong;

    result.push(
      enrichSong(merged, baseFile.ocrWarnings || [], {
        isModified: Boolean(override),
        isCustom: false,
      }),
    );
  }

  for (const override of Object.values(overrides)) {
    if (override.deleted || baseIds.has(override.id)) continue;
    const customSong: RawSong = {
      id: override.id,
      title: override.title,
      authors: override.authors,
      page: override.page,
      lines: override.lines,
      ...(override.category ? {category: override.category} : {}),
      ...(override.language ? {language: override.language} : {}),
      ...(override.key ? {key: override.key} : {}),
      ...(override.translation ? {translation: override.translation} : {}),
      ...(override.notes ? {notes: override.notes} : {}),
    };
    result.push(
      enrichSong(customSong, baseFile.ocrWarnings || [], {
        isModified: true,
        isCustom: true,
      }),
    );
  }

  return result;
}

export interface SearchMatch {
  song: EnrichedSong;
  score: number;
  matchReason: 'pagina' | 'titolo' | 'autore' | 'testo' | null;
}

export function searchSongs(songs: EnrichedSong[], rawQuery: string): SearchMatch[] {
  const query = normalizeText(rawQuery);
  if (!query) {
    return songs.map((song) => ({song, score: 0, matchReason: null}));
  }

  const isPureNumber = /^\d+$/.test(query);
  const terms = query.split(' ').filter(Boolean);
  const matches: SearchMatch[] = [];

  for (const song of songs) {
    const s = song.searchNormalized;
    let score = 0;
    let matchReason: SearchMatch['matchReason'] = null;

    if (isPureNumber && s.pageStr === query) {
      score = 1000;
      matchReason = 'pagina';
    } else if (isPureNumber && s.pageStr.startsWith(query)) {
      score = 700;
      matchReason = 'pagina';
    } else if (s.title === query) {
      score = 950;
      matchReason = 'titolo';
    } else if (s.title.startsWith(query)) {
      score = 800;
      matchReason = 'titolo';
    } else if (s.title.includes(query)) {
      score = 650;
      matchReason = 'titolo';
    } else if (s.authors.includes(query)) {
      score = 520;
      matchReason = 'autore';
    } else if (s.lyrics.includes(query)) {
      score = 400;
      matchReason = 'testo';
    } else if (terms.length > 1) {
      const combined = `${s.title} ${s.authors} ${s.pageStr} ${s.category} ${s.lyrics}`;
      if (terms.every((t) => combined.includes(t))) {
        score = terms.every((t) => s.title.includes(t)) ? 600 : 300;
        matchReason = terms.every((t) => s.title.includes(t)) ? 'titolo' : 'testo';
      }
    }

    if (score > 0) {
      matches.push({song, score, matchReason});
    }
  }

  matches.sort((a, b) => b.score - a.score || a.song.page - b.song.page);
  return matches;
}

export function buildExportRepertoireJson(
  baseFile: RepertoireFile,
  songs: EnrichedSong[],
): RepertoireFile {
  return {
    schemaVersion: baseFile.schemaVersion,
    source: baseFile.source,
    block: baseFile.block,
    pagesRange: baseFile.pagesRange,
    language: baseFile.language,
    ocrCorrections: baseFile.ocrCorrections || [],
    onlineDiscrepancies: baseFile.onlineDiscrepancies || [],
    ocrWarnings: baseFile.ocrWarnings || [],
    songs: songs.map((s) => {
      const clean: RawSong = {
        id: s.id,
        title: s.title,
        authors: s.authors,
        page: s.page,
        lines: s.lines.map((l) => ({chord: l.chord, lyric: l.lyric})),
      };
      if (s.category) clean.category = s.category;
      if (s.language) clean.language = s.language;
      if (s.key) clean.key = s.key;
      if (s.translation) clean.translation = s.translation;
      if (s.notes) clean.notes = s.notes;
      return clean;
    }),
  };
}

export function parseChordProLikeEditor(text: string): SongLine[] {
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  const result: SongLine[] = [];
  for (const line of rawLines) {
    const sepIndex = line.indexOf('||');
    if (sepIndex !== -1) {
      result.push({
        chord: line.slice(0, sepIndex).trim(),
        lyric: line.slice(sepIndex + 2).trim(),
      });
    } else {
      result.push({chord: '', lyric: line});
    }
  }
  return result;
}

export function formatLinesForEditor(lines: SongLine[]): string {
  return lines
    .map((l) => (l.chord && l.chord.trim() ? `${l.chord.trim()} || ${l.lyric}` : l.lyric))
    .join('\n');
}
