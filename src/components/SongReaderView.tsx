import {
  AlertCircle,
  ArrowLeft,
  Check,
  Edit3,
  Heart,
  ListPlus,
  Maximize2,
  Minus,
  Music,
  Plus,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  formatSemitoneOffset,
  transposeChordLine,
  transposeKeyLabel,
} from '../lib/chords';
import {buildSongShareUrl, sharePageLink} from '../lib/share';
import {isRefrainLine} from '../lib/songData';
import type {
  AccidentalPreference,
  DisplaySettings,
  EnrichedSong,
  Setlist,
} from '../lib/types';

interface Props {
  song: EnrichedSong;
  settings: DisplaySettings;
  semitones: number;
  isFavorite: boolean;
  setlists: Setlist[];
  canPropose: boolean;
  onBack: () => void;
  onChangeTranspose: (nextSemitones: number) => void;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => void;
  onToggleFavorite: () => void;
  onAddToSetlist: (setlistId: string, transpose: number) => void;
  onCreateSetlistWithSong: (title: string, transpose: number) => void;
  onOpenCelebration: () => void;
  onOpenProposeEdit: () => void;
}

export function SongReaderView({
  song,
  settings,
  semitones,
  isFavorite,
  setlists,
  canPropose,
  onBack,
  onChangeTranspose,
  onUpdateSettings,
  onToggleFavorite,
  onAddToSetlist,
  onCreateSetlistWithSong,
  onOpenCelebration,
  onOpenProposeEdit,
}: Props) {
  const [showSetlistModal, setShowSetlistModal] = useState(false);
  const [newSetlistName, setNewSetlistName] = useState('');
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);
  const [showWarnings, setShowWarnings] = useState(false);

  const activeKey = useMemo(
    () => transposeKeyLabel(song.detectedKey, semitones, settings.accidentalPreference),
    [song.detectedKey, semitones, settings.accidentalPreference],
  );

  const {mainLines, translationLines} = useMemo(() => {
    if (song.translationStartIndex !== null && song.translationStartIndex < song.lines.length) {
      return {
        mainLines: song.lines.slice(0, song.translationStartIndex),
        translationLines: song.lines.slice(song.translationStartIndex),
      };
    }
    return {mainLines: song.lines, translationLines: []};
  }, [song.lines, song.translationStartIndex]);

  const spacingClass =
    settings.lineSpacing === 'compact'
      ? 'space-y-1.5 leading-snug'
      : settings.lineSpacing === 'relaxed'
        ? 'space-y-5 leading-loose'
        : 'space-y-3 leading-relaxed';

  const cycleAccidental = () => {
    const order: AccidentalPreference[] = ['auto', 'sharp', 'flat'];
    const idx = order.indexOf(settings.accidentalPreference);
    onUpdateSettings({accidentalPreference: order[(idx + 1) % order.length]});
  };

  const accidentalLabel =
    settings.accidentalPreference === 'sharp'
      ? '#'
      : settings.accidentalPreference === 'flat'
        ? '♭'
        : 'Auto';

  const handleQuickAdd = (setlistId: string, title: string) => {
    onAddToSetlist(setlistId, semitones);
    setAddedFeedback(`Aggiunto a "${title}"`);
    setShowSetlistModal(false);
    setTimeout(() => setAddedFeedback(null), 2600);
  };

  const handleCreateAndAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSetlistName.trim();
    if (!trimmed) return;
    onCreateSetlistWithSong(trimmed, semitones);
    setNewSetlistName('');
    setShowSetlistModal(false);
    setAddedFeedback(`Creata scaletta "${trimmed}"`);
    setTimeout(() => setAddedFeedback(null), 2600);
  };

  const handleShareSong = async () => {
    const url = buildSongShareUrl(song.id, semitones);
    const outcome = await sharePageLink({
      title: `${song.title} — Il popolo canta`,
      text: `Apri il canto «${song.title}» su Il popolo canta:`,
      url,
    });
    if (outcome === 'copied') {
      setAddedFeedback('Link del canto copiato negli appunti');
      setTimeout(() => setAddedFeedback(null), 2600);
    }
  };

  const metadataParts = [
    settings.showPage ? `Pagina ${song.page}` : null,
    settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
    settings.showKey && activeKey ? `Tonalità ${activeKey}` : null,
    settings.showLanguage ? song.detectedLanguage : null,
    settings.showCategory && song.categories.length > 0 ? song.categories.join(', ') : null,
  ].filter(Boolean);

  return (
    <div className="space-y-5 pb-12 max-w-4xl mx-auto">
      {/* Top Reader Navigation Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 -ml-2 rounded-xl inline-flex items-center gap-2 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Indietro
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
              isFavorite
                ? 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400'
                : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleShareSong()}
            aria-label="Condividi link del canto"
            className="min-h-[44px] min-w-[44px] sm:px-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">Condividi</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSetlistModal(true)}
            aria-label="Aggiungi a una scaletta"
            className="min-h-[44px] px-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
          >
            <ListPlus className="w-4 h-4" />
            <span className="hidden sm:inline">Scaletta</span>
          </button>

          <button
            type="button"
            onClick={onOpenCelebration}
            aria-label="Apri in Modalità Celebrazione"
            className="min-h-[44px] px-3.5 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span className="hidden sm:inline">Celebrazione</span>
          </button>
        </div>
      </div>

      {addedFeedback && (
        <div
          role="status"
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-2.5 text-xs font-medium text-teal-900 dark:text-teal-200 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          {addedFeedback}
        </div>
      )}

      {/* Song Sheet Card */}
      <article className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-8 shadow-xs">
        <header className="pb-5 border-b border-stone-100 dark:border-stone-800/80">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 dark:text-stone-50 tracking-tight leading-snug">
            {song.title}
          </h1>
          {metadataParts.length > 0 && (
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 tabular-nums">
              {metadataParts.join(' · ')}
            </p>
          )}
        </header>

        {/* Compact Musical Controls Bar */}
        <div className="py-4 border-b border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-3">
          {/* Chords & Transposition Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateSettings({showChords: !settings.showChords})}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                settings.showChords
                  ? 'bg-teal-800/10 dark:bg-teal-400/15 border-teal-800/25 dark:border-teal-400/30 text-teal-900 dark:text-teal-200'
                  : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              {settings.showChords ? 'Accordi attivi' : 'Accordi nascosti'}
            </button>

            {song.hasChords && settings.showChords && (
              <div className="inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] p-0.5">
                <button
                  type="button"
                  onClick={() => onChangeTranspose(Math.max(-11, semitones - 1))}
                  aria-label="Abbassa di un semitono"
                  className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 text-xs font-semibold tabular-nums text-stone-800 dark:text-stone-200 whitespace-nowrap">
                  {formatSemitoneOffset(semitones)}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeTranspose(Math.min(11, semitones + 1))}
                  aria-label="Alza di un semitono"
                  className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                {semitones !== 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeTranspose(0)}
                    aria-label="Ripristina tonalità originale"
                    className="min-h-[38px] min-w-[36px] rounded-lg flex items-center justify-center text-teal-800 dark:text-teal-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={cycleAccidental}
                  title="Preferenza alterazioni (# / ♭ / Auto)"
                  className="min-h-[38px] px-2.5 ml-0.5 rounded-lg text-xs font-chords font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer"
                >
                  {accidentalLabel}
                </button>
              </div>
            )}
          </div>

          {/* Font Size Quick Controls */}
          <div className="inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] p-0.5">
            <button
              type="button"
              onClick={() => onUpdateSettings({fontSize: Math.max(14, settings.fontSize - 1)})}
              aria-label="Riduci dimensione testo"
              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
            >
              A−
            </button>
            <span className="px-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              {settings.fontSize}px
            </span>
            <button
              type="button"
              onClick={() => onUpdateSettings({fontSize: Math.min(28, settings.fontSize + 1)})}
              aria-label="Aumenta dimensione testo"
              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-stone-700 dark:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
            >
              A+
            </button>
          </div>
        </div>

        {/* Song Lines — Chords cleanly aligned above each corresponding lyric line */}
        <div
          className={`pt-6 ${spacingClass}`}
          style={{fontSize: `${settings.fontSize}px`}}
        >
          {mainLines.map((line, index) => {
            const hasChord = Boolean(line.chord && line.chord.trim());
            const hasLyric = Boolean(line.lyric && line.lyric.trim());
            if (!hasChord && !hasLyric) {
              return <div key={index} className="h-3" aria-hidden="true" />;
            }

            const refrain = isRefrainLine(line.lyric);
            const transposedChord = hasChord
              ? transposeChordLine(
                  line.chord,
                  semitones,
                  settings.accidentalPreference,
                  song.detectedKey,
                )
              : '';

            return (
              <div
                key={index}
                className={
                  refrain
                    ? 'rounded-2xl bg-teal-900/[0.04] dark:bg-teal-400/[0.06] px-4 py-2.5 my-2'
                    : ''
                }
              >
                {settings.showChords && hasChord && (
                  <div
                    className="font-chords font-bold tracking-wide text-teal-800 dark:text-teal-300 select-text whitespace-pre-wrap break-words"
                    style={{fontSize: `${Math.max(12, Math.round(settings.fontSize * 0.82))}px`}}
                  >
                    {transposedChord}
                  </div>
                )}
                {hasLyric && (
                  <p
                    className={`text-stone-900 dark:text-stone-100 whitespace-pre-wrap break-words ${
                      refrain ? 'font-semibold' : 'font-normal'
                    }`}
                  >
                    {line.lyric}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Optional Translation Section */}
        {settings.showTranslation && (song.explicitTranslation || translationLines.length > 0) && (
          <section className="mt-8 pt-6 border-t border-stone-200/80 dark:border-stone-800">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-3">
              Traduzione
            </h2>
            <div className="rounded-2xl bg-stone-50 dark:bg-[#0d1517]/70 p-4 sm:p-5 text-sm text-stone-700 dark:text-stone-300 leading-relaxed space-y-2">
              {song.explicitTranslation ? (
                <p className="whitespace-pre-wrap">{song.explicitTranslation}</p>
              ) : (
                translationLines.map((l, idx) => (
                  <p key={idx} className="whitespace-pre-wrap">
                    {l.lyric}
                  </p>
                ))
              )}
            </div>
          </section>
        )}

        {/* Song Notes (if added in official edits) */}
        {song.notes && (
          <section className="mt-6 rounded-2xl bg-stone-50 dark:bg-[#0d1517]/70 p-4 text-xs text-stone-600 dark:text-stone-400">
            <span className="font-semibold text-stone-800 dark:text-stone-200">Note: </span>
            {song.notes}
          </section>
        )}

        {/* Footer Actions: OCR Warnings + Propose Correction */}
        <footer className="mt-8 pt-5 border-t border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-3">
          {song.warnings.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowWarnings((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-400 hover:underline cursor-pointer"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              {song.warnings.length}{' '}
              {song.warnings.length === 1 ? 'segnalazione dai dati originali' : 'segnalazioni dai dati originali'}
            </button>
          ) : (
            <span />
          )}

          {canPropose && (
            <button
              type="button"
              onClick={onOpenProposeEdit}
              className="min-h-[40px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Proponi modifica o correzione
            </button>
          )}
        </footer>

        {showWarnings && song.warnings.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-4 text-xs text-amber-950 dark:text-amber-200 space-y-1.5">
            {song.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        )}
      </article>

      {/* Add to Setlist Modal */}
      {showSetlistModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Aggiungi a una scaletta"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                Aggiungi a una scaletta
              </h2>
              <button
                type="button"
                onClick={() => setShowSetlistModal(false)}
                aria-label="Chiudi"
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {setlists.length > 0 && (
              <div className="space-y-2 mb-5 max-h-56 overflow-y-auto">
                {setlists.map((sl) => (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => handleQuickAdd(sl.id, sl.title)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700/80 hover:border-teal-700 dark:hover:border-teal-500 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="font-medium text-sm text-stone-900 dark:text-stone-100 truncate">
                      {sl.title}
                    </span>
                    <span className="text-xs text-stone-500 tabular-nums shrink-0">
                      {sl.items.length} canti
                    </span>
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleCreateAndAdd} className="space-y-3 pt-3 border-t border-stone-100 dark:border-stone-800">
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                Oppure crea una nuova scaletta
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSetlistName}
                  onChange={(e) => setNewSetlistName(e.target.value)}
                  placeholder="Es. Domenica di Pasqua"
                  maxLength={120}
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-700/35"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-sm font-medium shrink-0 cursor-pointer"
                >
                  Crea
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
