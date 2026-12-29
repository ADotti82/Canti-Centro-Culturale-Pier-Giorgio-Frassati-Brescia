import {
  AudioWaveform,
  BookOpen,
  ChevronRight,
  Clock,
  Heart,
  ListMusic,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {searchSongs} from '../lib/songData';
import type {AppTab, DisplaySettings, EnrichedSong, RepertoireMeta, Setlist} from '../lib/types';
import {PWAInstallButton} from './PWAInstallButton';

interface Props {
  songs: EnrichedSong[];
  favorites: string[];
  recents: string[];
  setlists: Setlist[];
  settings: DisplaySettings;
  meta: RepertoireMeta;
  onSelectSong: (songId: string) => void;
  onNavigate: (tab: AppTab, initialSearch?: string) => void;
  onOpenCelebrationSetlist: (setlist: Setlist) => void;
}

export function HomeView({
  songs,
  favorites,
  recents,
  setlists,
  settings,
  meta,
  onSelectSong,
  onNavigate,
  onOpenCelebrationSetlist,
}: Props) {
  const [quickQuery, setQuickQuery] = useState('');

  const songMap = useMemo(() => {
    const map = new Map<string, EnrichedSong>();
    for (const s of songs) map.set(s.id, s);
    return map;
  }, [songs]);

  const instantMatches = useMemo(() => {
    if (!quickQuery.trim()) return [];
    return searchSongs(songs, quickQuery).slice(0, 6);
  }, [songs, quickQuery]);

  const recentSongs = useMemo(
    () => recents.map((id) => songMap.get(id)).filter((s): s is EnrichedSong => Boolean(s)).slice(0, 6),
    [recents, songMap],
  );

  const favoriteSongs = useMemo(
    () => favorites.map((id) => songMap.get(id)).filter((s): s is EnrichedSong => Boolean(s)).slice(0, 6),
    [favorites, songMap],
  );

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('repertoire', quickQuery.trim());
  };

  return (
    <div className="space-y-8 pb-6">
      {/* Brand Hero & Primary Search */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <img
              src="/icon.svg"
              alt="Logo Il popolo canta"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl shadow-xs shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 dark:text-stone-50">
                Il popolo canta
              </h1>
              <p className="text-sm font-medium text-teal-800 dark:text-teal-300 mt-0.5">
                Centro Culturale Pier Giorgio Frassati di Brescia | Canti
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
                {songs.length} canti nel repertorio · {meta.versionLabel}
              </p>
            </div>
          </div>
          <div className="hidden sm:block">
            <PWAInstallButton variant="compact" />
          </div>
        </div>

        <form onSubmit={handleSubmitSearch} className="relative">
          <Search
            className="w-5 h-5 text-stone-400 dark:text-stone-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Cerca per titolo, autore o testo..."
            aria-label="Cerca un canto"
            className="w-full min-h-[52px] pl-12 pr-24 rounded-2xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 text-base focus:outline-none focus:ring-2 focus:ring-teal-700/35 focus:border-teal-700 dark:focus:border-teal-500 transition-all"
          />
          <button
            type="submit"
            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Cerca
          </button>
        </form>

        {/* Instant Search Suggestions */}
        {instantMatches.length > 0 && (
          <div className="mt-3 rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d1517]/70 divide-y divide-stone-200/70 dark:divide-stone-800 overflow-hidden">
            {instantMatches.map(({song, matchReason}) => (
              <button
                key={song.id}
                type="button"
                onClick={() => onSelectSong(song.id)}
                className="w-full min-h-[52px] px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-teal-800/5 dark:hover:bg-teal-400/10 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                    {song.title}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate tabular-nums">
                    {[
                      settings.showPage ? `p. ${song.page}` : null,
                      settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
                      matchReason ? `corrispondenza in ${matchReason}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => onNavigate('repertoire', quickQuery.trim())}
              className="w-full min-h-[44px] px-4 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-800/5 text-center cursor-pointer"
            >
              Mostra tutti i risultati nel repertorio
            </button>
          </div>
        )}
      </section>

      {/* Quick Navigation Grid */}
      <section aria-label="Accesso rapido">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigate('repertoire')}
            className="group text-left rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 sm:p-5 hover:border-teal-700/40 dark:hover:border-teal-500/40 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center mb-3">
              <BookOpen className="w-5 h-5" />
            </div>
            <p className="font-semibold text-stone-900 dark:text-stone-100">Repertorio</p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
              {songs.length} canti completi
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('setlists')}
            className="group text-left rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 sm:p-5 hover:border-teal-700/40 dark:hover:border-teal-500/40 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center mb-3">
              <ListMusic className="w-5 h-5" />
            </div>
            <p className="font-semibold text-stone-900 dark:text-stone-100">Scalette</p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
              {setlists.length === 0
                ? 'Prepara la liturgia'
                : `${setlists.length} ${setlists.length === 1 ? 'scaletta salvata' : 'scalette salvate'}`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('favorites')}
            className="group text-left rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 sm:p-5 hover:border-teal-700/40 dark:hover:border-teal-500/40 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-700/10 dark:bg-amber-400/10 text-amber-700 dark:text-amber-300 flex items-center justify-center mb-3">
              <Heart className="w-5 h-5" />
            </div>
            <p className="font-semibold text-stone-900 dark:text-stone-100">Preferiti</p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
              {favorites.length === 0
                ? 'Nessun preferito'
                : `${favorites.length} ${favorites.length === 1 ? 'canto salvato' : 'canti salvati'}`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('tuner')}
            className="group text-left rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 sm:p-5 hover:border-teal-700/40 dark:hover:border-teal-500/40 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center mb-3">
              <AudioWaveform className="w-5 h-5" />
            </div>
            <p className="font-semibold text-stone-900 dark:text-stone-100">Accordatore</p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Chitarra e cromatico
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="group text-left rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 sm:p-5 hover:border-teal-700/40 dark:hover:border-teal-500/40 transition-all cursor-pointer col-span-2 sm:col-span-1"
          >
            <div className="w-10 h-10 rounded-xl bg-stone-200/70 dark:bg-stone-800 text-stone-700 dark:text-stone-300 flex items-center justify-center mb-3">
              <Settings className="w-5 h-5" />
            </div>
            <p className="font-semibold text-stone-900 dark:text-stone-100">Impostazioni</p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Accordi, testo, tema
            </p>
          </button>
        </div>
      </section>

      {/* Two-Column Content: Recents + Favorites / Setlists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recently Viewed */}
        <section className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between">
            <h2 className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2 text-sm">
              <Clock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Ultimi canti consultati
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('repertoire')}
              className="text-xs font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer"
            >
              Sfoglia tutti
            </button>
          </div>
          {recentSongs.length === 0 ? (
            <div className="p-6 text-sm text-stone-500 dark:text-stone-400">
              I canti che apri compariranno qui per un accesso immediato durante la preghiera.
            </div>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
              {recentSongs.map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => onSelectSong(song.id)}
                  className="w-full min-h-[58px] px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                      {song.title}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate tabular-nums">
                      {[
                        settings.showPage ? `p. ${song.page}` : null,
                        settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
                        settings.showKey && song.detectedKey ? song.detectedKey : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Favorites Preview */}
        <section className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between">
            <h2 className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2 text-sm">
              <Heart className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              I tuoi preferiti
            </h2>
            {favoriteSongs.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('favorites')}
                className="text-xs font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer"
              >
                Vedi tutti ({favorites.length})
              </button>
            )}
          </div>
          {favoriteSongs.length === 0 ? (
            <div className="p-6 text-sm text-stone-500 dark:text-stone-400">
              Tocca l’icona del cuore in qualsiasi canto per salvarlo nei tuoi preferiti personali.
            </div>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
              {favoriteSongs.map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => onSelectSong(song.id)}
                  className="w-full min-h-[58px] px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                      {song.title}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate tabular-nums">
                      {[
                        settings.showPage ? `p. ${song.page}` : null,
                        settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
                        settings.showKey && song.detectedKey ? song.detectedKey : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quick Launch Setlist if Available */}
      {setlists.length > 0 && (
        <section className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-stone-900 dark:text-stone-100 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Scalette pronte per la celebrazione
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('setlists')}
              className="text-xs font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer"
            >
              Gestisci
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {setlists.slice(0, 3).map((sl) => (
              <div
                key={sl.id}
                className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d1517]/60 p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm text-stone-900 dark:text-stone-100 truncate">
                    {sl.title}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    {sl.items.length} {sl.items.length === 1 ? 'canto' : 'canti'}
                  </p>
                </div>
                {sl.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenCelebrationSetlist(sl)}
                    className="min-h-[40px] px-3 rounded-lg bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium shrink-0 cursor-pointer"
                  >
                    Avvia
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* PWA Install Card & Collaborators Link */}
      <div className="space-y-3">
        <PWAInstallButton variant="card" />
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className="w-full rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] px-5 py-4 flex items-center justify-between gap-4 hover:border-teal-700/40 transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="font-medium text-sm text-stone-900 dark:text-stone-100">
                Area Collaboratori e Amministrazione
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Accesso riservato per proporre correzioni, approvare modifiche e gestire il repertorio ufficiale.
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
        </button>
      </div>
    </div>
  );
}
