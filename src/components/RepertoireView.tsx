import {ArrowUpDown, ChevronRight, Heart, Music, Search, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {ALL_CATEGORIES, CATEGORY_GROUPS} from '../lib/categories';
import {searchSongs} from '../lib/songData';
import type {DisplaySettings, EnrichedSong} from '../lib/types';

type SortMode = 'page' | 'alpha' | 'author';

interface Props {
  songs: EnrichedSong[];
  favorites: string[];
  settings: DisplaySettings;
  initialQuery?: string;
  onSelectSong: (songId: string) => void;
  onToggleFavorite: (songId: string) => void;
}

export function RepertoireView({
  songs,
  favorites,
  settings,
  initialQuery = '',
  onSelectSong,
  onToggleFavorite,
}: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [sortMode, setSortMode] = useState<SortMode>('alpha');
  const [languageFilter, setLanguageFilter] = useState<string>('Tutte');
  const [categoryFilter, setCategoryFilter] = useState<string>('Tutte');
  const [onlyWithChords, setOnlyWithChords] = useState(false);

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const availableLanguages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of songs) {
      counts.set(s.detectedLanguage, (counts.get(s.detectedLanguage) || 0) + 1);
    }
    return ['Tutte', ...Array.from(counts.keys()).sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0))];
  }, [songs]);

  const {categoryCounts, extraCategories} = useMemo(() => {
    const counts = new Map<string, number>();
    const officialSet = new Set<string>(ALL_CATEGORIES);
    const extras = new Set<string>();
    for (const s of songs) {
      for (const cat of s.categories) {
        counts.set(cat, (counts.get(cat) || 0) + 1);
        if (!officialSet.has(cat)) extras.add(cat);
      }
    }
    return {
      categoryCounts: counts,
      extraCategories: Array.from(extras).sort((a, b) => a.localeCompare(b, 'it')),
    };
  }, [songs]);

  const filteredMatches = useMemo(() => {
    const baseMatches = searchSongs(songs, query);
    const filtered = baseMatches.filter(({song}) => {
      if (languageFilter !== 'Tutte' && song.detectedLanguage !== languageFilter) return false;
      if (categoryFilter !== 'Tutte' && !song.categories.includes(categoryFilter)) return false;
      if (onlyWithChords && !song.hasChords) return false;
      return true;
    });

    if (!query.trim()) {
      filtered.sort((a, b) => {
        if (sortMode === 'alpha') {
          return a.song.title.localeCompare(b.song.title, 'it');
        }
        if (sortMode === 'author') {
          const authA = a.song.authors[0] || 'zzzz';
          const authB = b.song.authors[0] || 'zzzz';
          return authA.localeCompare(authB, 'it') || a.song.title.localeCompare(b.song.title, 'it');
        }
        return a.song.page - b.song.page || a.song.title.localeCompare(b.song.title, 'it');
      });
    }
    return filtered;
  }, [songs, query, languageFilter, categoryFilter, onlyWithChords, sortMode]);

  const hasActiveFilters =
    languageFilter !== 'Tutte' || categoryFilter !== 'Tutte' || onlyWithChords || query.trim().length > 0;

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
            Repertorio
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
            {filteredMatches.length === songs.length
              ? `${songs.length} canti totali`
              : `${filteredMatches.length} di ${songs.length} canti trovati`}
          </p>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 space-y-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per titolo, autore o testo..."
            aria-label="Filtra repertorio"
            className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700/35 focus:border-teal-700"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Pulisci ricerca"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sort Selector */}
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] px-3 min-h-[40px]">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-500" />
            <select
              aria-label="Ordinamento"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="bg-transparent text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer"
            >
              <option value="page">Ordine di pagina</option>
              <option value="alpha">Ordine alfabetico (A–Z)</option>
              <option value="author">Per autore</option>
            </select>
          </div>

          {/* Language Filter */}
          {availableLanguages.length > 2 && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] px-3 min-h-[40px]">
              <span className="text-xs text-stone-500">Lingua:</span>
              <select
                aria-label="Filtra per lingua"
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                className="bg-transparent text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer"
              >
                {availableLanguages.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Category Filter (grouped liturgical taxonomy) */}
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] px-3 min-h-[40px] max-w-full">
            <span className="text-xs text-stone-500 shrink-0">Categoria:</span>
            <select
              aria-label="Filtra per categoria"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-transparent text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer max-w-[230px] sm:max-w-[300px] truncate"
            >
              <option value="Tutte">Tutte le categorie</option>
              {CATEGORY_GROUPS.map((group) => (
                <optgroup key={group.id} label={group.label}>
                  {group.categories.map((cat) => {
                    const count = categoryCounts.get(cat) || 0;
                    return (
                      <option key={cat} value={cat}>
                        {cat} ({count})
                      </option>
                    );
                  })}
                </optgroup>
              ))}
              {extraCategories.length > 0 && (
                <optgroup label="Altre categorie">
                  {extraCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat} ({categoryCounts.get(cat) || 0})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Only With Chords Toggle */}
          <button
            type="button"
            onClick={() => setOnlyWithChords((v) => !v)}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              onlyWithChords
                ? 'bg-teal-800 text-white border-teal-800 dark:bg-teal-600 dark:border-teal-600'
                : 'border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            Solo con accordi
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setLanguageFilter('Tutte');
                setCategoryFilter('Tutte');
                setOnlyWithChords(false);
              }}
              className="min-h-[40px] px-3 text-xs font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer"
            >
              Reimposta filtri
            </button>
          )}
        </div>
      </div>

      {/* Song List */}
      {filteredMatches.length === 0 ? (
        <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-10 text-center">
          <p className="font-medium text-stone-800 dark:text-stone-200">
            Nessun canto corrisponde alla ricerca
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Prova con un altro termine, un numero di pagina o rimuovi i filtri attivi.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden">
          {filteredMatches.map(({song, matchReason}) => {
            const isFav = favSet.has(song.id);
            const metaParts = [
              settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
              settings.showCategory && song.categories.length > 0
                ? song.categories.join(', ')
                : null,
              settings.showLanguage && song.detectedLanguage !== 'Italiano'
                ? song.detectedLanguage
                : null,
              settings.showKey && song.detectedKey ? `Ton. ${song.detectedKey}` : null,
              matchReason === 'categoria'
                ? 'trovato nella categoria'
                : matchReason === 'testo'
                  ? 'trovato nel testo'
                  : null,
            ].filter(Boolean);

            return (
              <div
                key={song.id}
                className="flex items-center hover:bg-stone-50/90 dark:hover:bg-stone-800/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectSong(song.id)}
                  className="flex-1 min-w-0 min-h-[64px] px-4 sm:px-5 py-3 text-left flex items-center gap-3.5 cursor-pointer"
                >
                  {settings.showPage && (
                    <span className="w-10 shrink-0 text-right font-chords text-xs font-semibold text-teal-800 dark:text-teal-400 tabular-nums">
                      {song.page}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-stone-900 dark:text-stone-100 truncate text-[15px]">
                      {song.title}
                    </p>
                    {metaParts.length > 0 && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                        {metaParts.join(' · ')}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-300 dark:text-stone-600 shrink-0 hidden sm:block" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(song.id)}
                  aria-label={isFav ? `Rimuovi ${song.title} dai preferiti` : `Aggiungi ${song.title} ai preferiti`}
                  className="min-h-[48px] min-w-[48px] mr-1.5 flex items-center justify-center rounded-xl text-stone-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      isFav ? 'fill-amber-600 text-amber-600 dark:fill-amber-400 dark:text-amber-400' : ''
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
