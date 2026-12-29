import type {AccidentalPreference, SongLine} from './types';

const SHARP_SCALE = ['DO', 'DO#', 'RE', 'RE#', 'MI', 'FA', 'FA#', 'SOL', 'SOL#', 'LA', 'LA#', 'SI'] as const;
const FLAT_SCALE = ['DO', 'REb', 'RE', 'MIb', 'MI', 'FA', 'SOLb', 'SOL', 'LAb', 'LA', 'SIb', 'SI'] as const;

const NOTE_TO_SEMITONE: Record<string, number> = {
  DO: 0,
  'DO#': 1,
  REb: 1,
  RE: 2,
  'RE#': 3,
  MIb: 3,
  MI: 4,
  FAb: 4,
  'MI#': 5,
  FA: 5,
  'FA#': 6,
  SOLb: 6,
  SOL: 7,
  'SOL#': 8,
  LAb: 8,
  LA: 9,
  'LA#': 10,
  SIb: 10,
  SI: 11,
  DOb: 11,
  'SI#': 0,
};

// Keys that conventionally prefer flats in Italian notation
const FLAT_SEMITONES = new Set([1, 3, 5, 8, 10]); // REb, MIb, FA, LAb, SIb

// Tokens that are non-chord performance markers or unparseable OCR fragments
const NON_CHORD_TOKENS = new Set(['(2v.)', '(X2)', '(x2)', '4', '7', '(7)', '(4)', 'SO']);

// Valid single Italian chord root+accidental matcher (SOL must precede SO)
const NOTE_REGEX = /(SOL|DO|RE|MI|FA|LA|SI)(#|b|♭)?/g;

// Recognize whether a whitespace-delimited token actually represents chord notation
const SINGLE_CHORD_PART =
  '(?:SOL|DO|RE|MI|FA|LA|SI)(?:#|b|♭)?(?:maj7|m7|dim7|dim|aug|sus4|sus2|add9|add11|add2|m|min|-|\\+|°|ø|7\\+|7|6|9|11|13|4|2|5)*';
const CHORD_TOKEN_REGEX = new RegExp(
  `^\\(?\\/?(?:${SINGLE_CHORD_PART})+(?:\\/(?:(?:${SINGLE_CHORD_PART})+|[0-9]+)?)*\\)?$`,
);

function mod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

export function transposeNote(
  root: string,
  accidental: string | undefined,
  semitones: number,
  preference: AccidentalPreference = 'auto',
  preferFlatContext = false,
): string {
  const normalizedAcc = accidental === '♭' ? 'b' : accidental || '';
  const key = `${root}${normalizedAcc}`;
  const baseIndex = NOTE_TO_SEMITONE[key];
  if (baseIndex === undefined) {
    return `${root}${accidental || ''}`;
  }
  const targetIndex = mod12(baseIndex + semitones);

  if (preference === 'sharp') {
    return SHARP_SCALE[targetIndex];
  }
  if (preference === 'flat') {
    return FLAT_SCALE[targetIndex];
  }
  // Auto: honor context or standard Italian flat keys (SIb, MIb, LAb, REb)
  const useFlats = preferFlatContext || FLAT_SEMITONES.has(targetIndex);
  return useFlats ? FLAT_SCALE[targetIndex] : SHARP_SCALE[targetIndex];
}

export function isChordToken(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed || NON_CHORD_TOKENS.has(trimmed)) return false;
  return CHORD_TOKEN_REGEX.test(trimmed);
}

export function transposeChordToken(
  token: string,
  semitones: number,
  preference: AccidentalPreference = 'auto',
  preferFlatContext = false,
): string {
  if (semitones === 0 && preference === 'auto') return token;
  const trimmed = token.trim();
  if (!isChordToken(trimmed)) {
    return token;
  }

  return token.replace(NOTE_REGEX, (_match, root: string, acc?: string) => {
    const tokenHadFlat = acc === 'b' || acc === '♭';
    const tokenHadSharp = acc === '#';
    const contextFlat =
      preference === 'auto'
        ? tokenHadFlat
          ? true
          : tokenHadSharp
            ? false
            : preferFlatContext
        : preferFlatContext;

    return transposeNote(root, acc, semitones, preference, contextFlat);
  });
}

export function transposeChordLine(
  chordLine: string,
  semitones: number,
  preference: AccidentalPreference = 'auto',
  originalKey?: string | null,
): string {
  if (!chordLine || !chordLine.trim()) return chordLine;
  if (semitones === 0 && preference === 'auto') return chordLine;

  let preferFlatContext = false;
  if (originalKey) {
    const rootMatch = originalKey.match(/^(SOL|DO|RE|MI|FA|LA|SI)(#|b|♭)?/);
    if (rootMatch) {
      const idx = NOTE_TO_SEMITONE[`${rootMatch[1]}${rootMatch[2] === '♭' ? 'b' : rootMatch[2] || ''}`];
      if (idx !== undefined) {
        const transposedRoot = mod12(idx + semitones);
        preferFlatContext = FLAT_SEMITONES.has(transposedRoot);
      }
    }
  }

  // Split preserving whitespace so visual alignment spacing is kept intact
  return chordLine
    .split(/(\s+)/)
    .map((part) => {
      if (!part.trim()) return part;
      return transposeChordToken(part, semitones, preference, preferFlatContext);
    })
    .join('');
}

export function detectSongKey(lines: SongLine[]): string | null {
  for (const line of lines) {
    if (!line.chord || !line.chord.trim()) continue;
    const tokens = line.chord.trim().split(/\s+/);
    for (const token of tokens) {
      if (!isChordToken(token)) continue;
      const clean = token.replace(/^\(+/, '').replace(/^\/+/, '');
      const match = clean.match(/^(SOL|DO|RE|MI|FA|LA|SI)(#|b|♭)?(-|m(?![a-z]))?/);
      if (match) {
        const root = match[1];
        const acc = match[2] === '♭' ? 'b' : match[2] || '';
        const minor = match[3] ? '-' : '';
        return `${root}${acc}${minor}`;
      }
    }
  }
  return null;
}

export function transposeKeyLabel(
  keyLabel: string | null,
  semitones: number,
  preference: AccidentalPreference = 'auto',
): string | null {
  if (!keyLabel) return null;
  if (semitones === 0 && preference === 'auto') return keyLabel;
  return transposeChordToken(keyLabel, semitones, preference, false);
}

export function formatSemitoneOffset(semitones: number): string {
  if (semitones === 0) return 'Originale';
  return semitones > 0 ? `+${semitones} st` : `${semitones} st`;
}
