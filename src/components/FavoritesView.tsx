import {ArrowUpDown, ChevronRight, Heart} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {DisplaySettings, EnrichedSong} from '../lib/types';

type FavSort = 'added' | 'page' | 'alpha';

interface Props {
  songs: EnrichedSong[];
  favorites: string[];
  settings: DisplaySettings;
  onSelectSong: (songId: string) => void;
  onToggleFavorite: (songId: string) => void;
}

export function FavoritesView({
  songs,
  favorites,
  settings,
  onSelectSong,
  onToggleFavorite,
}: Props) {
  const [sortMode, setSortMode] = useState<FavSort>('added');

  const favSongs = useMemo(() => {
    const map = new Map(songs.map((s) => [s.id, s]));
    const list = favorites
      .map((id) => map.get(id))
      .filter((s): s is EnrichedSong => Boolean(s));

    if (sortMode === 'page') {
      return [...list].sort((a, b) => a.page - b.page);
    }
    if (sortMode === 'alpha') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title, 'it'));
    }
    return list;
  }, [songs, favorites, sortMode]);

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
            Preferiti
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
            {favSongs.length}{' '}
            {favSongs.length === 1 ? 'canto salvato sul dispositivo' : 'canti salvati sul dispositivo'}
          </p>
        </div>

        {favSongs.length > 1 && (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] px-3 min-h-[40px]">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-500" />
            <select
              aria-label="Ordina preferiti"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as FavSort)}
              className="bg-transparent text-xs font-medium text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer"
            >
              <option value="added">Ordine di salvataggio</option>
              <option value="page">Ordine di pagina</option>
              <option value="alpha">Ordine alfabetico (A–Z)</option>
            </select>
          </div>
        )}
      </div>

      {favSongs.length === 0 ? (
        <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-amber-700/10 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto mb-3">
            <Heart className="w-6 h-6" />
          </div>
          <h2 className="font-semibold text-stone-900 dark:text-stone-100">
            Nessun canto nei preferiti
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
            Apri un canto dal repertorio e tocca l’icona del cuore per averlo sempre a portata di mano, anche offline.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden">
          {favSongs.map((song) => {
            const metaParts = [
              settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
              settings.showKey && song.detectedKey ? `Ton. ${song.detectedKey}` : null,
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
                    <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                      {song.title}
                    </p>
                    {metaParts.length > 0 && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                        {metaParts.join(' · ')}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-300 dark:text-stone-600 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(song.id)}
                  aria-label={`Rimuovi ${song.title} dai preferiti`}
                  className="min-h-[48px] min-w-[48px] mr-1.5 flex items-center justify-center rounded-xl text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors cursor-pointer"
                >
                  <Heart className="w-4 h-4 fill-current" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
