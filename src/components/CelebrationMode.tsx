import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Music,
  Plus,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {transposeChordLine, transposeKeyLabel} from '../lib/chords';
import {isRefrainLine} from '../lib/songData';
import type {DisplaySettings, EnrichedSong, SetlistItem} from '../lib/types';

interface Props {
  title: string;
  items: SetlistItem[];
  songs: EnrichedSong[];
  settings: DisplaySettings;
  initialIndex?: number;
  onClose: () => void;
}

export function CelebrationMode({
  title,
  items,
  songs,
  settings,
  initialIndex = 0,
  onClose,
}: Props) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [fontSize, setFontSize] = useState(Math.max(22, settings.fontSize + 6));
  const [showChords, setShowChords] = useState(settings.showChords);
  const [localTransposes, setLocalTransposes] = useState<Record<number, number>>(() => {
    const init: Record<number, number> = {};
    items.forEach((it, idx) => {
      init[idx] = it.transpose || 0;
    });
    return init;
  });

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const validItems = useMemo(
    () => items.filter((it) => songMap.has(it.songId)),
    [items, songMap],
  );

  const safeIndex = Math.min(currentIndex, Math.max(0, validItems.length - 1));
  const currentItem = validItems[safeIndex];
  const song = currentItem ? songMap.get(currentItem.songId) : undefined;
  const semitones = localTransposes[safeIndex] ?? 0;

  useEffect(() => {
    // Request browser fullscreen when supported; gracefully ignore if blocked by iframe/iOS
    const docEl = document.documentElement;
    if (docEl.requestFullscreen) {
      docEl.requestFullscreen().catch(() => {});
    }
    return () => {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && safeIndex < validItems.length - 1) {
        setCurrentIndex((i) => i + 1);
      }
      if (e.key === 'ArrowLeft' && safeIndex > 0) {
        setCurrentIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, safeIndex, validItems.length]);

  if (!song) {
    return null;
  }

  const activeKey = transposeKeyLabel(song.detectedKey, semitones, settings.accidentalPreference);
  const linesToRender =
    song.translationStartIndex !== null && !settings.showTranslation
      ? song.lines.slice(0, song.translationStartIndex)
      : song.lines;

  return (
    <div className="fixed inset-0 z-50 bg-[#0b1214] text-stone-100 flex flex-col overflow-hidden">
      {/* Discrete Top Bar */}
      <header className="px-4 sm:px-6 py-3 border-b border-stone-800/80 flex items-center justify-between gap-3 shrink-0 bg-[#0e171a]">
        <div className="min-w-0">
          <p className="text-xs text-teal-400/90 font-medium truncate">
            {title}
            {validItems.length > 1 ? ` · Canto ${safeIndex + 1} di ${validItems.length}` : ''}
            {currentItem?.note ? ` · ${currentItem.note}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowChords((v) => !v)}
            aria-label="Mostra o nascondi accordi"
            className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              showChords ? 'bg-teal-600/25 text-teal-200' : 'bg-stone-800 text-stone-400'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Accordi</span>
          </button>

          {showChords && song.hasChords && (
            <div className="inline-flex items-center rounded-xl bg-stone-800/80 p-0.5">
              <button
                type="button"
                onClick={() =>
                  setLocalTransposes((prev) => ({
                    ...prev,
                    [safeIndex]: Math.max(-11, (prev[safeIndex] ?? 0) - 1),
                  }))
                }
                aria-label="Abbassa tonalità"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-stone-700 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-xs font-chords text-teal-300 tabular-nums">
                {semitones === 0 ? '0' : semitones > 0 ? `+${semitones}` : semitones}
              </span>
              <button
                type="button"
                onClick={() =>
                  setLocalTransposes((prev) => ({
                    ...prev,
                    [safeIndex]: Math.min(11, (prev[safeIndex] ?? 0) + 1),
                  }))
                }
                aria-label="Alza tonalità"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-stone-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="inline-flex items-center rounded-xl bg-stone-800/80 p-0.5">
            <button
              type="button"
              onClick={() => setFontSize((f) => Math.max(18, f - 2))}
              aria-label="Testo più piccolo"
              className="min-h-[36px] min-w-[36px] text-xs font-semibold rounded-lg hover:bg-stone-700 cursor-pointer"
            >
              A−
            </button>
            <button
              type="button"
              onClick={() => setFontSize((f) => Math.min(44, f + 2))}
              aria-label="Testo più grande"
              className="min-h-[36px] min-w-[36px] text-xs font-semibold rounded-lg hover:bg-stone-700 cursor-pointer"
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Esci da Modalità Celebrazione"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-stone-800 hover:bg-stone-700 flex items-center justify-center text-stone-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main High-Readability Scrollable Stage */}
      <main className="flex-1 overflow-y-auto px-5 sm:px-10 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="mb-8 pb-5 border-b border-stone-800">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white leading-tight">
              {song.title}
            </h1>
            <p className="text-sm text-stone-400 mt-2 tabular-nums">
              {[
                settings.showPage ? `Pagina ${song.page}` : null,
                settings.showKey && activeKey ? `Tonalità ${activeKey}` : null,
                settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          <div className="space-y-4 leading-relaxed" style={{fontSize: `${fontSize}px`}}>
            {linesToRender.map((line, idx) => {
              const hasChord = Boolean(line.chord && line.chord.trim());
              const hasLyric = Boolean(line.lyric && line.lyric.trim());
              if (!hasChord && !hasLyric) return <div key={idx} className="h-4" />;
              const refrain = isRefrainLine(line.lyric);
              return (
                <div
                  key={idx}
                  className={
                    refrain ? 'rounded-2xl bg-teal-400/[0.08] px-5 py-3 my-2' : ''
                  }
                >
                  {showChords && hasChord && (
                    <div
                      className="font-chords font-bold text-teal-300 tracking-wide whitespace-pre-wrap"
                      style={{fontSize: `${Math.max(15, Math.round(fontSize * 0.78))}px`}}
                    >
                      {transposeChordLine(
                        line.chord,
                        semitones,
                        settings.accidentalPreference,
                        song.detectedKey,
                      )}
                    </div>
                  )}
                  {hasLyric && (
                    <p
                      className={`text-stone-50 whitespace-pre-wrap ${
                        refrain ? 'font-semibold' : ''
                      }`}
                    >
                      {line.lyric}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* Setlist Prev/Next Bottom Bar (shown only when >1 song) */}
      {validItems.length > 1 && (
        <footer className="px-4 sm:px-6 py-3 border-t border-stone-800 bg-[#0e171a] flex items-center justify-between gap-4 pb-safe shrink-0">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            className="min-h-[48px] px-4 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-30 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
            Precedente
          </button>

          <span className="text-xs text-stone-400 tabular-nums">
            {safeIndex + 1} / {validItems.length}
          </span>

          <button
            type="button"
            disabled={safeIndex >= validItems.length - 1}
            onClick={() => setCurrentIndex((i) => Math.min(validItems.length - 1, i + 1))}
            className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-30 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            Successivo
            <ChevronRight className="w-5 h-5" />
          </button>
        </footer>
      )}
    </div>
  );
}
