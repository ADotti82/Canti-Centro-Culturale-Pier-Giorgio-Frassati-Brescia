import rawRepertoireData from '../data/canti_puliti.json';
import {normalizeSongCategories, resolveSongCategories} from './categories';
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
  flags: {isModified: boolean; isCustom: boolean; hasExplicitCategoryField?: boolean},
): EnrichedSong {
  const detectedKey = song.key && song.key.trim() ? song.key.trim() : detectSongKey(song.lines);
  const detectedLanguage = detectLanguage(song);
  const categories = resolveSongCategories(
    song,
    detectedLanguage,
    Boolean(flags.hasExplicitCategoryField),
  );
  const primaryCategory = categories[0] || undefined;
  const hasChords = song.lines.some((l) => Boolean(l.chord && l.chord.trim()));
  const translationStartIndex = song.translation
    ? null
    : detectTranslationStartIndex(song, detectedLanguage);
  const warnings = findSongWarnings(song, warningsPool);

  return {
    ...song,
    category: primaryCategory,
    categories,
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
      category: normalizeText(categories.join(' ')),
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
    const hasExplicitCategories = Boolean(
      override &&
        (Array.isArray(override.categories) || typeof override.category === 'string'),
    );
    const merged: RawSong = override
      ? {
          id: baseSong.id,
          title: override.title,
          authors: override.authors,
          page: override.page,
          lines: override.lines,
          ...(override.category ? {category: override.category} : {}),
          ...(Array.isArray(override.categories) ? {categories: override.categories} : {}),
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
        hasExplicitCategoryField: hasExplicitCategories,
      }),
    );
  }

  for (const override of Object.values(overrides)) {
    if (override.deleted || baseIds.has(override.id)) continue;
    const hasExplicitCategories =
      Array.isArray(override.categories) || typeof override.category === 'string';
    const customSong: RawSong = {
      id: override.id,
      title: override.title,
      authors: override.authors,
      page: override.page,
      lines: override.lines,
      ...(override.category ? {category: override.category} : {}),
      ...(Array.isArray(override.categories) ? {categories: override.categories} : {}),
      ...(override.language ? {language: override.language} : {}),
      ...(override.key ? {key: override.key} : {}),
      ...(override.translation ? {translation: override.translation} : {}),
      ...(override.notes ? {notes: override.notes} : {}),
    };
    result.push(
      enrichSong(customSong, baseFile.ocrWarnings || [], {
        isModified: true,
        isCustom: true,
        hasExplicitCategoryField: hasExplicitCategories,
      }),
    );
  }

  return result;
}

export interface SearchMatch {
  song: EnrichedSong;
  score: number;
  matchReason: 'pagina' | 'titolo' | 'autore' | 'categoria' | 'testo' | null;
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
    } else if (s.category.includes(query)) {
      score = 460;
      matchReason = 'categoria';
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
      if (s.categories.length > 0) {
        clean.category = s.categories[0];
        clean.categories = s.categories;
      } else if (s.category) {
        clean.category = s.category;
      }
      if (s.language) clean.language = s.language;
      if (s.key) clean.key = s.key;
      if (s.translation) clean.translation = s.translation;
      if (s.notes) clean.notes = s.notes;
      return clean;
    }),
  };
}

/**
 * Parses a JSON file uploaded by a collaborator or admin.
 * Supports: a single song object, an array of songs, or a wrapper `{ songs: [...] }`.
 */
export function parseImportedSongsJson(rawText: string): RawSong[] {
  const parsed: unknown = JSON.parse(rawText);
  let candidates: unknown[] = [];

  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.songs)) {
      candidates = obj.songs;
    } else if (typeof obj.title === 'string') {
      candidates = [obj];
    }
  }

  const normalized: RawSong[] = [];
  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title) continue;

    let lines: SongLine[] = [];
    if (Array.isArray(raw.lines)) {
      lines = raw.lines
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
        .map((l) => ({
          chord: typeof l.chord === 'string' ? l.chord : '',
          lyric: typeof l.lyric === 'string' ? l.lyric : '',
        }));
    } else if (typeof raw.text === 'string') {
      lines = parseChordProLikeEditor(raw.text);
    }

    const page = Math.max(0, Math.min(9999, Number(raw.page) || 0));
    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    const id =
      rawId && /^[a-zA-Z0-9_-]{1,128}$/.test(rawId) ? rawId : slugifySongId(title, page);

    const authors: string[] = Array.isArray(raw.authors)
      ? raw.authors.map((a) => String(a || '').trim()).filter(Boolean)
      : typeof raw.author === 'string' && raw.author.trim()
        ? raw.author
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean)
        : [];

    const categories = normalizeSongCategories({
      categories: raw.categories,
      category: raw.category,
    });

    const song: RawSong = {
      id,
      title: title.slice(0, 200),
      authors: authors.slice(0, 20),
      page,
      lines: lines.slice(0, 400),
    };
    if (categories.length > 0) {
      song.category = categories[0];
      song.categories = categories;
    }
    if (typeof raw.language === 'string' && raw.language.trim()) {
      song.language = raw.language.trim().slice(0, 40);
    }
    if (typeof raw.key === 'string' && raw.key.trim()) {
      song.key = raw.key.trim().slice(0, 24);
    }
    if (typeof raw.translation === 'string' && raw.translation.trim()) {
      song.translation = raw.translation.trim().slice(0, 12000);
    }
    if (typeof raw.notes === 'string' && raw.notes.trim()) {
      song.notes = raw.notes.trim().slice(0, 2000);
    }

    normalized.push(song);
  }

  return normalized;
}

export type ImportEntryKind = 'new' | 'edit' | 'duplicate';

export interface ClassifiedImportEntry {
  key: string;
  song: RawSong;
  existing: EnrichedSong | null;
  kind: ImportEntryKind;
  matchReason?: string;
}

export interface ClassifiedImportResult {
  items: ClassifiedImportEntry[];
  unchangedCount: number;
  counts: {
    new: number;
    edit: number;
    duplicate: number;
  };
}

function normalizeDuplicateKey(input: string): string {
  return normalizeText(input)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getIncipitKey(lines: SongLine[]): string {
  for (const line of lines) {
    const cleaned = normalizeDuplicateKey(line.lyric || '');
    if (cleaned.length >= 24) {
      return cleaned.slice(0, 80);
    }
  }
  return '';
}

function isSameSongContent(item: RawSong, existing: EnrichedSong): boolean {
  const itemCats = normalizeSongCategories(item);
  const sameCategories =
    itemCats.length === 0 ||
    JSON.stringify(itemCats) === JSON.stringify(existing.categories);
  const sameAuthors =
    JSON.stringify(item.authors) === JSON.stringify(existing.authors);
  const sameLines = JSON.stringify(item.lines) === JSON.stringify(existing.lines);
  return (
    existing.title === item.title &&
    existing.page === item.page &&
    sameAuthors &&
    sameLines &&
    sameCategories
  );
}

/**
 * Classifies all parsed songs from a JSON file without any hard batch limit,
 * separating brand-new songs, updates to existing songs (same ID),
 * possible duplicates (same normalized title, same incipit, or repeated inside the JSON),
 * and already-identical songs.
 */
export function classifyImportedSongs(
  parsedSongs: RawSong[],
  existingSongs: EnrichedSong[],
): ClassifiedImportResult {
  const existingById = new Map<string, EnrichedSong>();
  const existingByTitle = new Map<string, EnrichedSong>();
  const existingByIncipit = new Map<string, EnrichedSong>();

  for (const song of existingSongs) {
    existingById.set(song.id, song);
    const titleKey = normalizeDuplicateKey(song.title);
    if (titleKey && !existingByTitle.has(titleKey)) {
      existingByTitle.set(titleKey, song);
    }
    const incipitKey = getIncipitKey(song.lines);
    if (incipitKey && !existingByIncipit.has(incipitKey)) {
      existingByIncipit.set(incipitKey, song);
    }
  }

  const seenIdsInFile = new Map<string, string>();
  const seenTitlesInFile = new Map<string, string>();

  const items: ClassifiedImportEntry[] = [];
  let unchangedCount = 0;
  const counts = {new: 0, edit: 0, duplicate: 0};

  parsedSongs.forEach((rawItem, index) => {
    const titleKey = normalizeDuplicateKey(rawItem.title);
    const incipitKey = getIncipitKey(rawItem.lines);
    const key = `${index}:${rawItem.id}`;

    // 1. Repeated inside the same uploaded JSON file
    const repeatedByIdTitle = seenIdsInFile.get(rawItem.id);
    const repeatedByTitle = titleKey ? seenTitlesInFile.get(titleKey) : undefined;
    if (repeatedByIdTitle || repeatedByTitle) {
      const existingMatch =
        existingById.get(rawItem.id) ||
        (titleKey ? existingByTitle.get(titleKey) : undefined) ||
        null;
      const uniqueSong: RawSong = repeatedByIdTitle
        ? {...rawItem, id: `${rawItem.id.slice(0, 118)}-dup-${index + 1}`}
        : rawItem;
      counts.duplicate++;
      items.push({
        key,
        song: uniqueSong,
        existing: existingMatch,
        kind: 'duplicate',
        matchReason: `Ripetuto nello stesso file JSON (come «${repeatedByIdTitle || repeatedByTitle}»)`,
      });
      return;
    }

    seenIdsInFile.set(rawItem.id, rawItem.title);
    if (titleKey) {
      seenTitlesInFile.set(titleKey, rawItem.title);
    }

    // 2. Exact ID match in existing repertoire
    const existingByIdMatch = existingById.get(rawItem.id);
    if (existingByIdMatch) {
      if (isSameSongContent(rawItem, existingByIdMatch)) {
        unchangedCount++;
        return;
      }
      counts.edit++;
      items.push({
        key,
        song: rawItem,
        existing: existingByIdMatch,
        kind: 'edit',
        matchReason: `Aggiorna «${existingByIdMatch.title}»${existingByIdMatch.page ? ` (p. ${existingByIdMatch.page})` : ''}`,
      });
      return;
    }

    // 3. Same normalized title as an existing song (different ID)
    const titleMatch = titleKey ? existingByTitle.get(titleKey) : undefined;
    if (titleMatch) {
      counts.duplicate++;
      items.push({
        key,
        song: rawItem,
        existing: titleMatch,
        kind: 'duplicate',
        matchReason: `Già nel canzoniere con stesso titolo: «${titleMatch.title}»${titleMatch.page ? ` (p. ${titleMatch.page})` : ''}`,
      });
      return;
    }

    // 4. Same opening lyric line (incipit) as an existing song
    const incipitMatch = incipitKey ? existingByIncipit.get(incipitKey) : undefined;
    if (incipitMatch) {
      counts.duplicate++;
      items.push({
        key,
        song: rawItem,
        existing: incipitMatch,
        kind: 'duplicate',
        matchReason: `Stesso incipit di «${incipitMatch.title}»${incipitMatch.page ? ` (p. ${incipitMatch.page})` : ''}`,
      });
      return;
    }

    // 5. Brand-new song
    counts.new++;
    items.push({
      key,
      song: rawItem,
      existing: null,
      kind: 'new',
    });
  });

  return {items, unchangedCount, counts};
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
