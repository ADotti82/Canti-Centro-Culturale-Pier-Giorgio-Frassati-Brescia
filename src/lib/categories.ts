import type {RawSong} from './types';

export interface CategoryGroup {
  id: 'messa' | 'tempi' | 'devozione';
  label: string;
  categories: readonly string[];
}

export const CATEGORY_GROUPS: readonly CategoryGroup[] = [
  {
    id: 'messa',
    label: 'Momenti della Messa',
    categories: [
      'Ingresso',
      "Aspersione (con l'acqua benedetta)",
      'Atto penitenziale / Kyrie',
      'Gloria',
      'Salmo responsoriale',
      'Sequenza',
      'Acclamazione al Vangelo (Alleluia / Lode a te)',
      'Professione di fede (Credo)',
      'Preghiera dei fedeli (Invocazioni)',
      'Presentazione dei doni (Offertorio)',
      'Santo',
      'Acclamazione dopo la consacrazione',
      'Amen (Dossologia)',
      'Padre Nostro',
      'Scambio della pace / Agnello di Dio',
      'Comunione',
      'Ringraziamento',
      'Congedo / Finale',
    ],
  },
  {
    id: 'tempi',
    label: 'Tempi liturgici e Solennità',
    categories: [
      'Avvento',
      'Natale ed Epifania',
      'Quaresima',
      'Settimana Santa e Triduo',
      'Pasqua',
      'Ascensione',
      'Pentecoste / Spirito Santo',
      'Santissima Trinità',
      'Tempo Ordinario',
      'Corpus Domini / Cristo Re',
      'Santi e Solennità',
    ],
  },
  {
    id: 'devozione',
    label: 'Devozione, Sacramenti e altri generi',
    categories: [
      'Canti mariani',
      'Adorazione eucaristica',
      'Liturgia delle Ore (Lodi, Vespri, Compieta)',
      'Preghiere e litanie',
      'Sacramenti (Battesimo, Cresima, Matrimonio, Ordine, Unzione)',
      'Esequie',
      'Canoni e meditazione (es. Taizé)',
      'Inni e canti di cammino / animazione',
      'Canti missionari e di fraternità',
      'Canti per bambini / fanciulli',
      'Gregoriano / Tradizione latina',
    ],
  },
] as const;

export const ALL_CATEGORIES: readonly string[] = CATEGORY_GROUPS.flatMap(
  (group) => [...group.categories],
);

export const MAX_CATEGORIES_PER_SONG = 10;

function stripDiacriticsLower(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const CANONICAL_BY_NORMALIZED = new Map<string, string>(
  ALL_CATEGORIES.map((cat) => [stripDiacriticsLower(cat), cat]),
);

function canonicalizeCategory(raw: string): string {
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, '').trim();
  if (!cleaned) return '';
  const match = CANONICAL_BY_NORMALIZED.get(stripDiacriticsLower(cleaned));
  return (match || cleaned).slice(0, 80);
}

/**
 * Splits a legacy comma/semicolon-separated category string without breaking
 * canonical categories that contain commas inside parentheses.
 */
function splitLegacyCategoryString(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const exact = CANONICAL_BY_NORMALIZED.get(stripDiacriticsLower(trimmed));
  if (exact) return [exact];

  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;

    if ((ch === ',' || ch === ';') && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function normalizeSongCategories(input: {
  categories?: unknown;
  category?: unknown;
}): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (val: string) => {
    const canonical = canonicalizeCategory(val);
    if (!canonical) return;
    const key = stripDiacriticsLower(canonical);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(canonical);
  };

  if (Array.isArray(input.categories)) {
    for (const item of input.categories) {
      if (typeof item === 'string') {
        for (const piece of splitLegacyCategoryString(item)) {
          push(piece);
        }
      }
    }
  }

  if (typeof input.category === 'string' && input.category.trim()) {
    for (const piece of splitLegacyCategoryString(input.category)) {
      push(piece);
    }
  }

  return out.slice(0, MAX_CATEGORIES_PER_SONG);
}

/**
 * Curated, non-destructive initial liturgical classification for bundled songs
 * that do not yet carry explicit user/collaborator categories.
 */
export function suggestInitialCategories(
  song: RawSong,
  detectedLanguage: string,
): string[] {
  const title = stripDiacriticsLower(song.title || '');
  const authors = stripDiacriticsLower((song.authors || []).join(' '));
  const lyrics = stripDiacriticsLower(
    (song.lines || [])
      .slice(0, 28)
      .map((l) => l.lyric || '')
      .join(' '),
  );
  const full = `${title} ${authors} ${lyrics}`;

  const cats = new Set<string>();
  const add = (category: string) => cats.add(category);

  // 1. Gregoriano / Tradizione latina
  if (
    detectedLanguage === 'Latino' ||
    /\b(gregoriano|laudario di cortona|lauda medievale|anonimo medievale)\b/.test(authors) ||
    /\b(stabat mater|veni creator|rorate coeli|non nobis|regina coeli|ubi caritas|adeste fideles|dulcis,?\s*christe|adoro te devote|o spes mea|sanctus|victimae pascali|crux fidelis|salve regina|jesu dulcis memoria|jesu tibi vivo)\b/.test(
      title,
    )
  ) {
    add('Gregoriano / Tradizione latina');
  }

  // 2. Salmo responsoriale
  if (/\bsalmo\b/.test(title) || /\bsalterio\b/.test(authors)) {
    add('Salmo responsoriale');
  }

  // 3. Specific Mass parts
  if (/\b(kyrie|atto penitenziale|canto di contrizione|miserere)\b/.test(title) || /\b(perdono|pieta della mia colpa|peccato|contrizione)\b/.test(title + ' ' + lyrics.slice(0, 200))) {
    if (
      /\b(contrizione|miserere|se tu m'accogli|tornero|dal fondo del dolore|io non sono degno)\b/.test(
        title,
      )
    ) {
      add('Atto penitenziale / Kyrie');
    }
  }

  if (/^gloria\b/.test(title) || /\bgloria in excelsis\b/.test(full)) {
    add('Gloria');
  }

  if (/\b(victimae pascali|stabat mater|veni creator)\b/.test(title)) {
    add('Sequenza');
  }

  if (/\balleluia\b/.test(title)) {
    add('Acclamazione al Vangelo (Alleluia / Lode a te)');
  }

  if (/\bcredo\b/.test(title)) {
    add('Professione di fede (Credo)');
  }

  if (
    /\b(offertorio|prendi la mia vita|il sacrificio|quant'e dolce o salvatore)\b/.test(title) ||
    /\b(mani vuote|ti offriamo|offrire con amore|pane e vino)\b/.test(lyrics.slice(0, 260))
  ) {
    add('Presentazione dei doni (Offertorio)');
  }

  if (/^(sanctus|santo)\b/.test(title)) {
    add('Santo');
  }

  if (/^padre nostro\b/.test(title)) {
    add('Padre Nostro');
  }

  if (/\b(agnello di dio|agnus dei|scambio della pace)\b/.test(title)) {
    add('Scambio della pace / Agnello di Dio');
  }

  if (
    /\b(prendete e mangiate|d'amor pane dolcissimo|gustate e vedete|adoro te devote|io non sono degno|dulcis,?\s*christe|ubi caritas)\b/.test(
      title,
    ) ||
    /\b(questo e il mio corpo|questo e il mio sangue|pane vivo|pane di vita|cibo mi hai dato)\b/.test(
      lyrics.slice(0, 320),
    )
  ) {
    add('Comunione');
  }

  if (
    /\b(adoro te devote|ti adoro,?\s*redentore|d'amor pane dolcissimo|qui presso a te)\b/.test(
      title,
    )
  ) {
    add('Adorazione eucaristica');
  }

  if (
    /\b(grazie signore|tu sei un dio fedele|laudato si|cantico dei redenti|oh happy day|come e grande|ti lodo signore)\b/.test(
      title,
    )
  ) {
    add('Ringraziamento');
  }

  // 4. Liturgical seasons & solemnities
  if (
    /\b(rorate coeli|maranatha|apparira|nella notte,?\s*o dio|manca poco)\b/.test(title) ||
    /\b(maranatha|veglieremo con le lampade|vieni signore gesu)\b/.test(lyrics.slice(0, 260))
  ) {
    add('Avvento');
  }

  if (
    /\b(adeste fideles|in questa notte splendida|mary did you know|go tell it on the mountain|aria di neve)\b/.test(
      title,
    ) ||
    /\b(betlemme|nato il salvatore|notte di natale|jesus christ is born)\b/.test(
      lyrics.slice(0, 300),
    )
  ) {
    add('Natale ed Epifania');
  }

  if (
    /\b(canto di contrizione|miserere|dal fondo del dolore|tornero|zaccheo|se tu m'accogli|poverta)\b/.test(
      title,
    )
  ) {
    add('Quaresima');
  }

  if (
    /\b(stabat mater|crux fidelis|cantico della passione|de la crudel morte|tu mi guardi dalla croce|mio dio perche mi hai abbandonato|il monologo di giuda|ubi caritas)\b/.test(
      title,
    )
  ) {
    add('Settimana Santa e Triduo');
  }

  if (
    /\b(victimae pascali|regina coeli|cristo risusciti|la pietra|lord of the dance)\b/.test(
      title,
    ) ||
    /\b(cristo e risorto|risorto dai morti|pasqua)\b/.test(lyrics.slice(0, 260))
  ) {
    add('Pasqua');
  }

  if (
    /\b(veni creator|discendi santo spirito|nicodemo)\b/.test(title) ||
    /\b(vieni santo spirito|spirito creatore|spirito santo)\b/.test(lyrics.slice(0, 220))
  ) {
    add('Pentecoste / Spirito Santo');
  }

  if (/\btrinita\b/.test(title)) {
    add('Santissima Trinità');
  }

  if (/\b(adoro te devote|d'amor pane dolcissimo|re del cielo)\b/.test(title)) {
    add('Corpus Domini / Cristo Re');
  }

  if (
    /\b(canzone per francesco|inno delle scolte di assisi|oh when the saints|laudato si)\b/.test(
      title,
    )
  ) {
    add('Santi e Solennità');
  }

  // 5. Marian
  if (
    /\b(madre di dio|madre sublime|vangelo secondo maria|mira il tuo popolo|stabat mater|regina coeli|senza te,?\s*sacra regina|salve regina|stella del mattino|ave maria|reina de la paz|hail holy queen|mary did you know)\b/.test(
      title,
    )
  ) {
    add('Canti mariani');
  }

  // 6. Liturgy of the Hours
  if (
    /\b(trappiste di vitorchiano|liturgia delle ore)\b/.test(authors) ||
    /\b(l'aurora risplende|fu luce la prima parola|prima che sorga l'alba|nel primo chiarore|al mattino|dolce e la sera|rossa sera|nel silenzio della notte|nella notte,?\s*o dio)\b/.test(
      title,
    )
  ) {
    add('Liturgia delle Ore (Lodi, Vespri, Compieta)');
  }

  // 7. Canons & Meditation / Prayer
  if (/\b(niente ti turbi|ubi caritas|kumbaya|jesu tibi vivo|non nobis)\b/.test(title)) {
    add('Canoni e meditazione (es. Taizé)');
  }

  if (
    /\b(sincera preghiera|parla,?\s*signore|kumbaya|nobody knows|it's me|se avessi mai commesso|desiderio del cielo|la fedelta|vengo signore|sollevo gli occhi|se tu non ci fossi|acqua pura|l'ultimo colpo d'ala)\b/.test(
      title,
    )
  ) {
    add('Preghiere e litanie');
  }

  // 8. Children / Youth
  if (
    /\b(i due liocorni|billy il treno|pim pam|ueae|giona nella balena|amico,?\s*vieni giu dal fico|la piroga|teach your children|quattro infermieri)\b/.test(
      title,
    )
  ) {
    add('Canti per bambini / fanciulli');
  }

  // 9. Missionary & Fraternity / Spirituals
  if (
    /\b(com'e bello,?\s*com'e dolce|we shall overcome|canzone degli uomini liberi|lascia che il mondo|sarajevo|canzone dell'appartenenza|down by the riverside|i will follow him|amazing grace|freedom|go down moses|witness|sometimes i feel|hold on|swing low|my lord,?\s*what a morning)\b/.test(
      title,
    ) ||
    /\b(spiritual|gospel)\b/.test(authors)
  ) {
    add('Canti missionari e di fraternità');
  }

  // 10. Liturgical entrance / closing suggestions for joyful praise songs
  if (
    /\b(cantico dei redenti|laudato si|narrano i cieli|tu sei un dio fedele|il popolo canta|laude novella|oh happy day|i will follow him)\b/.test(
      title,
    )
  ) {
    add('Ingresso');
  }
  if (/\b(la strada|e' la mia strada|il viaggio|inno delle scolte|laudato si|congedo)\b/.test(title)) {
    add('Congedo / Finale');
  }

  // 11. Walking / community animation / folk & songwriter repertoire
  if (
    cats.size === 0 ||
    /\b(gs|gaber|battisti|bob dylan|carosone|john denver|u2|ranieri|quartana|ronza|crosby)\b/.test(
      authors,
    ) ||
    /\b(strada|viaggio|compagnia|compan|banda|ballata|canzone|cha cha|mattone|traccia|popolo canta|fiume|nave|liberta|amici|amico|avventura|country roads|wild rover|foggy dew|climbin|jump down|gerico|michael,?\s*row|old time religion|mary,?\s*don't weep|forever young)\b/.test(
      title,
    )
  ) {
    // If it's clearly a liturgical/prayer song with no category yet, assign Tempo Ordinario;
    // otherwise assign Inni e canti di cammino / animazione.
    const looksLiturgical =
      /\b(signore|gesu|cristo|dio|padre|spirito|chiesa|salvezza|vangelo|preghiera|croce|cielo|grazia|fede|santo)\b/.test(
        title + ' ' + lyrics.slice(0, 260),
      );
    if (cats.size === 0 && looksLiturgical && !/\b(gaber|battisti|dylan|u2|carosone|denver)\b/.test(authors)) {
      add('Tempo Ordinario');
    } else if (
      cats.size === 0 ||
      /\b(strada|viaggio|compagnia|banda|cha cha|popolo canta|country roads|climbin|wild rover|inno delle scolte|gs)\b/.test(
        title + ' ' + authors,
      )
    ) {
      add('Inni e canti di cammino / animazione');
    }
  }

  return Array.from(cats).slice(0, MAX_CATEGORIES_PER_SONG);
}

export function resolveSongCategories(
  song: RawSong,
  detectedLanguage: string,
  hasExplicitCategoryField: boolean,
): string[] {
  const explicit = normalizeSongCategories(song);
  if (explicit.length > 0 || hasExplicitCategoryField) {
    return explicit;
  }
  return suggestInitialCategories(song, detectedLanguage);
}
