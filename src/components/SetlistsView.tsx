import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Link2,
  ListMusic,
  Maximize2,
  Plus,
  Search,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {formatSemitoneOffset} from '../lib/chords';
import {fetchSharedSetlist} from '../lib/cloudService';
import {
  buildSetlistShareUrl,
  copyTextToClipboard,
  parseSharedSetlistFromUrlOrText,
  sharePageLink,
} from '../lib/share';
import {searchSongs} from '../lib/songData';
import type {DisplaySettings, EnrichedSong, Setlist, SharedSetlistPayload} from '../lib/types';

interface Props {
  songs: EnrichedSong[];
  setlists: Setlist[];
  settings: DisplaySettings;
  activeSetlistId: string | null;
  onActiveSetlistIdChange: (id: string | null) => void;
  sharedSetlist: SharedSetlistPayload | null;
  sharedSetlistError?: string | null;
  onOpenSharedSetlist: (payload: SharedSetlistPayload, cloudShareId?: string | null) => void;
  onDismissSharedSetlist: () => void;
  onSaveSharedLocally: (shared: SharedSetlistPayload) => void;
  onSaveSetlists: (next: Setlist[]) => void;
  onSelectSong: (songId: string, overrideTranspose?: number) => void;
  onLaunchCelebration: (setlist: Setlist) => void;
}

export function SetlistsView({
  songs,
  setlists,
  settings,
  activeSetlistId,
  onActiveSetlistIdChange,
  sharedSetlist,
  sharedSetlistError,
  onOpenSharedSetlist,
  onDismissSharedSetlist,
  onSaveSharedLocally,
  onSaveSetlists,
  onSelectSong,
  onLaunchCelebration,
}: Props) {
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [openingLink, setOpeningLink] = useState(false);
  const [pastedLink, setPastedLink] = useState('');
  const [openingLinkBusy, setOpeningLinkBusy] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const activeSetlist = setlists.find((s) => s.id === activeSetlistId) || setlists[0] || null;

  useEffect(() => {
    if (activeSetlist && activeSetlist.id !== activeSetlistId) {
      onActiveSetlistIdChange(activeSetlist.id);
    } else if (!activeSetlist && activeSetlistId !== null) {
      onActiveSetlistIdChange(null);
    }
  }, [activeSetlist, activeSetlistId, onActiveSetlistIdChange]);

  const pickerResults = useMemo(
    () => searchSongs(songs, pickerQuery).slice(0, 40),
    [songs, pickerQuery],
  );

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3400);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const now = new Date().toISOString();
    const created: Setlist = {
      id: `sl_${Date.now()}`,
      title,
      notes: '',
      items: [],
      createdAt: now,
      updatedAt: now,
    };
    onSaveSetlists([created, ...setlists]);
    onActiveSetlistIdChange(created.id);
    setNewTitle('');
    setCreating(false);
    setShareUrl(null);
  };

  const updateActive = (updater: (sl: Setlist) => Setlist) => {
    if (!activeSetlist) return;
    const updated = updater({...activeSetlist, updatedAt: new Date().toISOString()});
    onSaveSetlists(setlists.map((s) => (s.id === activeSetlist.id ? updated : s)));
  };

  const handleDuplicate = (sl: Setlist) => {
    const now = new Date().toISOString();
    const copy: Setlist = {
      ...sl,
      id: `sl_${Date.now()}`,
      title: `${sl.title} (copia)`,
      items: sl.items.map((it) => ({...it})),
      createdAt: now,
      updatedAt: now,
    };
    onSaveSetlists([copy, ...setlists]);
    onActiveSetlistIdChange(copy.id);
    showToast('Scaletta duplicata.');
  };

  const handleDelete = (id: string) => {
    const next = setlists.filter((s) => s.id !== id);
    onSaveSetlists(next);
    if (activeSetlistId === id) {
      onActiveSetlistIdChange(next[0]?.id || null);
    }
    setConfirmDeleteId(null);
    setShareUrl(null);
    showToast('Scaletta eliminata.');
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    updateActive((sl) => {
      const target = index + delta;
      if (target < 0 || target >= sl.items.length) return sl;
      const items = [...sl.items];
      const [moved] = items.splice(index, 1);
      items.splice(target, 0, moved);
      return {...sl, items};
    });
  };

  const handleExportJson = (sl: Setlist) => {
    const payload = {
      format: 'canti-della-comunita-scaletta',
      version: 1,
      title: sl.title,
      notes: sl.notes,
      items: sl.items,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scaletta-${sl.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File JSON della scaletta scaricato.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data.title !== 'string' || !Array.isArray(data.items)) {
        throw new Error('Formato file non valido.');
      }
      const now = new Date().toISOString();
      const imported: Setlist = {
        id: `sl_${Date.now()}`,
        title: data.title.slice(0, 120),
        notes: typeof data.notes === 'string' ? data.notes.slice(0, 1000) : '',
        items: data.items
          .filter((it: unknown) => it && typeof (it as {songId?: unknown}).songId === 'string')
          .map((it: {songId: string; note?: string; transpose?: number}) => ({
            songId: it.songId,
            note: typeof it.note === 'string' ? it.note.slice(0, 500) : '',
            transpose: typeof it.transpose === 'number' ? it.transpose : 0,
          })),
        createdAt: now,
        updatedAt: now,
      };
      onSaveSetlists([imported, ...setlists]);
      onActiveSetlistIdChange(imported.id);
      showToast(`Scaletta "${imported.title}" importata.`);
    } catch {
      showToast('Impossibile importare: seleziona un file JSON di scaletta valido.');
    } finally {
      e.target.value = '';
    }
  };

  const handleShareSetlist = async (
    target: {title: string; notes: string; items: Setlist['items']},
    showInlineUrl: boolean,
  ) => {
    if (!target.items.length) {
      showToast('Aggiungi almeno un canto alla scaletta prima di condividerla.');
      return;
    }
    const link = buildSetlistShareUrl(target);
    if (showInlineUrl) {
      setShareUrl(link);
    }
    const countLabel = target.items.length === 1 ? '1 canto' : `${target.items.length} canti`;
    const outcome = await sharePageLink({
      title: `${target.title} — Scaletta | Il popolo canta`,
      text: `Apri la scaletta «${target.title}» (${countLabel}) su Il popolo canta:`,
      url: link,
    });
    if (outcome === 'copied') {
      showToast('Link scaletta copiato negli appunti.');
    } else if (outcome === 'shared') {
      showToast('Scaletta condivisa.');
    } else if (outcome === 'failed') {
      showToast('Link pronto qui sotto: copialo per condividerlo.');
    }
  };

  const handleOpenPastedLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseSharedSetlistFromUrlOrText(pastedLink);
    if (!parsed) {
      showToast('Link non riconosciuto. Incolla un link scaletta di Il popolo canta.');
      return;
    }
    if (parsed.payload) {
      onOpenSharedSetlist(parsed.payload, null);
      setPastedLink('');
      setOpeningLink(false);
      showToast(`Scaletta «${parsed.payload.title}» aperta.`);
      return;
    }
    if (parsed.cloudShareId) {
      setOpeningLinkBusy(true);
      try {
        const remote = await fetchSharedSetlist(parsed.cloudShareId);
        if (!remote) {
          showToast('Scaletta non trovata: controlla il link e riprova.');
        } else {
          onOpenSharedSetlist(remote, parsed.cloudShareId);
          setPastedLink('');
          setOpeningLink(false);
          showToast(`Scaletta «${remote.title}» aperta.`);
        }
      } catch {
        showToast(
          'Impossibile aprire questo vecchio link cloud (verifica rete o quota). Chiedi di ricondividerla con il nuovo link autonomo.',
        );
      } finally {
        setOpeningLinkBusy(false);
      }
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {sharedSetlistError && !sharedSetlist && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <p className="leading-relaxed">{sharedSetlistError}</p>
        </div>
      )}

      {/* Shared Setlist Viewer Banner (opened via ?scalettaData=... or legacy ?scaletta=...) */}
      {sharedSetlist && (
        <section className="rounded-3xl border border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                Scaletta condivisa · riconosciuta dall’app
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-stone-900 dark:text-stone-50 mt-1">
                {sharedSetlist.title}
              </h2>
              {sharedSetlist.notes && (
                <p className="text-sm text-stone-700 dark:text-stone-300 mt-1">
                  {sharedSetlist.notes}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onLaunchCelebration({
                    id: 'shared',
                    title: sharedSetlist.title,
                    notes: sharedSetlist.notes,
                    items: sharedSetlist.items,
                    createdAt: '',
                    updatedAt: '',
                  })
                }
                className="min-h-[42px] px-3.5 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Modalità Celebrazione
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveSharedLocally(sharedSetlist);
                  showToast('Copia salvata nelle tue scalette.');
                }}
                className="min-h-[42px] px-3.5 rounded-xl border border-teal-700/30 bg-white dark:bg-[#131e21] text-teal-900 dark:text-teal-200 text-xs font-medium cursor-pointer"
              >
                Salva copia locale
              </button>
              <button
                type="button"
                onClick={() => void handleShareSetlist(sharedSetlist, false)}
                className="min-h-[42px] px-3.5 rounded-xl border border-teal-700/30 bg-white dark:bg-[#131e21] text-teal-900 dark:text-teal-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Condividi
              </button>
              <button
                type="button"
                onClick={onDismissSharedSetlist}
                aria-label="Chiudi scaletta condivisa"
                className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
            {sharedSetlist.items.map((item, idx) => {
              const song = songMap.get(item.songId);
              if (!song) {
                return (
                  <div
                    key={`${item.songId}-${idx}`}
                    className="w-full min-h-[58px] px-4 py-3 text-left flex items-center justify-between gap-3 bg-stone-50/70 dark:bg-[#0d1517]/60"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-stone-600 dark:text-stone-400 truncate">
                        {idx + 1}. Canto non ancora presente sul dispositivo ({item.songId})
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-500 truncate">
                        {[
                          item.transpose !== 0 ? formatSemitoneOffset(item.transpose) : null,
                          item.note ? item.note : null,
                          'Usa Impostazioni → Forza aggiornamento se è un canto nuovo',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                );
              }
              return (
                <button
                  key={`${item.songId}-${idx}`}
                  type="button"
                  onClick={() => onSelectSong(song.id, item.transpose)}
                  className="w-full min-h-[58px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-stone-800/40 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                      {idx + 1}. {song.title}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate tabular-nums">
                      {[
                        settings.showPage ? `p. ${song.page}` : null,
                        item.transpose !== 0 ? formatSemitoneOffset(item.transpose) : null,
                        item.note ? item.note : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
            Scalette
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Prepara i canti per la Messa, la preghiera e gli incontri; condividi con un link riconosciuto dall’app anche offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => {
              setOpeningLink((v) => !v);
              setCreating(false);
            }}
            className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Apri da link
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Importa JSON
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setOpeningLink(false);
            }}
            className="min-h-[42px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuova scaletta
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 px-4 py-2.5 text-xs font-medium text-teal-900 dark:text-teal-200 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          {statusMessage}
        </div>
      )}

      {openingLink && (
        <form
          onSubmit={(e) => void handleOpenPastedLink(e)}
          className="rounded-2xl border border-teal-200 dark:border-teal-800/70 bg-white dark:bg-[#131e21] p-4 space-y-2.5"
        >
          <p className="text-xs text-stone-600 dark:text-stone-300">
            Incolla qui un link o un messaggio ricevuto (es. da WhatsApp o Telegram) per aprire subito la scaletta nell’app:
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              autoFocus
              value={pastedLink}
              onChange={(e) => setPastedLink(e.target.value)}
              placeholder="Incolla il link della scaletta..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-700/35"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={openingLinkBusy || !pastedLink.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {openingLinkBusy ? 'Apertura…' : 'Apri scaletta'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpeningLink(false);
                  setPastedLink('');
                }}
                className="min-h-[44px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-sm text-stone-600 dark:text-stone-300 cursor-pointer"
              >
                Annulla
              </button>
            </div>
          </div>
        </form>
      )}

      {creating && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Titolo della scaletta (es. Veglia di Pentecoste)"
            maxLength={120}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-700/35"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-sm font-medium cursor-pointer"
            >
              Crea
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="min-h-[44px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-sm text-stone-600 dark:text-stone-300 cursor-pointer"
            >
              Annulla
            </button>
          </div>
        </form>
      )}

      {setlists.length === 0 ? (
        <div className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center mx-auto">
            <ListMusic className="w-6 h-6" />
          </div>
          <h2 className="font-semibold text-stone-900 dark:text-stone-100">
            Nessuna scaletta creata
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
            Crea la tua prima scaletta per ordinare i canti, aggiungere note sui momenti liturgici e condividerla con il coro.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Setlist Sidebar */}
          <div className="lg:col-span-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
            {setlists.map((sl) => {
              const active = sl.id === activeSetlist?.id;
              return (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => {
                    onActiveSetlistIdChange(sl.id);
                    setShareUrl(null);
                  }}
                  className={`w-full min-h-[60px] px-4 py-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-800/8 dark:bg-teal-400/10'
                      : 'hover:bg-stone-50 dark:hover:bg-stone-800/40'
                  }`}
                >
                  <p
                    className={`font-medium text-sm truncate ${
                      active
                        ? 'text-teal-900 dark:text-teal-200'
                        : 'text-stone-900 dark:text-stone-100'
                    }`}
                  >
                    {sl.title}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
                    {sl.items.length} {sl.items.length === 1 ? 'canto' : 'canti'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Setlist Editor */}
          {activeSetlist && (
            <div className="lg:col-span-8 rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-5">
              <div className="space-y-3">
                <input
                  type="text"
                  value={activeSetlist.title}
                  onChange={(e) =>
                    updateActive((sl) => ({...sl, title: e.target.value.slice(0, 120)}))
                  }
                  aria-label="Titolo scaletta"
                  className="w-full font-display text-xl sm:text-2xl font-semibold bg-transparent text-stone-900 dark:text-stone-50 border-b border-transparent hover:border-stone-200 dark:hover:border-stone-700 focus:border-teal-700 focus:outline-none pb-1"
                />
                <textarea
                  rows={2}
                  value={activeSetlist.notes}
                  onChange={(e) =>
                    updateActive((sl) => ({...sl, notes: e.target.value.slice(0, 1000)}))
                  }
                  placeholder="Annotazioni generali per la celebrazione (es. tonalità di riferimento, indicazioni per l’assemblea)..."
                  className="w-full rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d1517] px-3.5 py-2.5 text-sm text-stone-800 dark:text-stone-200 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-teal-700/35"
                />
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2">
                {activeSetlist.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onLaunchCelebration(activeSetlist)}
                    className="min-h-[42px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Avvia Celebrazione
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowPicker(true)}
                  className="min-h-[42px] px-3.5 rounded-xl border border-teal-800/30 dark:border-teal-400/30 bg-teal-800/5 dark:bg-teal-400/10 text-teal-900 dark:text-teal-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Aggiungi canto
                </button>

                {activeSetlist.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleShareSetlist(activeSetlist, true)}
                    className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Condividi scaletta
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleExportJson(activeSetlist)}
                  className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Esporta JSON
                </button>

                <button
                  type="button"
                  onClick={() => handleDuplicate(activeSetlist)}
                  className="min-h-[42px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplica
                </button>

                {confirmDeleteId === activeSetlist.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDelete(activeSetlist.id)}
                      className="min-h-[42px] px-3 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-medium cursor-pointer"
                    >
                      Conferma elimina
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[42px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs cursor-pointer"
                    >
                      Annulla
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeSetlist.id)}
                    className="min-h-[42px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Elimina
                  </button>
                )}
              </div>

              {/* Generated Shareable Link Box */}
              {shareUrl && (
                <div className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-4 space-y-2">
                  <p className="text-xs font-medium text-teal-900 dark:text-teal-200">
                    Link autonomo della scaletta (riconosciuto direttamente dall’app anche offline, senza accesso):
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#0d1517] border border-teal-200 dark:border-teal-800 text-xs font-chords text-stone-800 dark:text-stone-200"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(shareUrl).then((ok) => {
                          showToast(ok ? 'Link copiato negli appunti.' : 'Seleziona e copia il link.');
                        });
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-teal-800 text-white text-xs font-medium shrink-0 cursor-pointer"
                    >
                      Copia
                    </button>
                  </div>
                </div>
              )}

              {/* Setlist Items */}
              {activeSetlist.items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 p-8 text-center text-sm text-stone-500 dark:text-stone-400">
                  Nessun canto ancora in questa scaletta. Tocca <strong>Aggiungi canto</strong> per iniziare.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeSetlist.items.map((item, idx) => {
                    const song = songMap.get(item.songId);
                    if (!song) return null;
                    return (
                      <div
                        key={`${item.songId}-${idx}`}
                        className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-[#0d1517]/50 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectSong(song.id, item.transpose)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <p className="font-medium text-sm text-stone-900 dark:text-stone-100 truncate">
                              {idx + 1}. {song.title}
                            </p>
                            <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                              {[
                                settings.showPage ? `p. ${song.page}` : null,
                                song.detectedKey ? `Ton. ${song.detectedKey}` : null,
                                item.transpose !== 0 ? formatSemitoneOffset(item.transpose) : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveItem(idx, -1)}
                              aria-label="Sposta su"
                              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeSetlist.items.length - 1}
                              onClick={() => moveItem(idx, 1)}
                              aria-label="Sposta giù"
                              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateActive((sl) => ({
                                  ...sl,
                                  items: sl.items.filter((_, i) => i !== idx),
                                }))
                              }
                              aria-label="Rimuovi canto dalla scaletta"
                              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={item.note}
                          onChange={(e) =>
                            updateActive((sl) => ({
                              ...sl,
                              items: sl.items.map((it, i) =>
                                i === idx ? {...it, note: e.target.value.slice(0, 500)} : it,
                              ),
                            }))
                          }
                          placeholder="Momento o nota (es. Ingresso, Offertorio, Comunione, solo strofe 1 e 3)..."
                          className="w-full min-h-[38px] px-3 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] text-xs text-stone-700 dark:text-stone-300 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-teal-700/30"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Song Picker Modal */}
      {showPicker && activeSetlist && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Seleziona un canto dal repertorio"
        >
          <div className="w-full sm:max-w-lg max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-800 overflow-hidden shadow-xl">
            <div className="p-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                Aggiungi canto a “{activeSetlist.title}”
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowPicker(false);
                  setPickerQuery('');
                }}
                aria-label="Chiudi"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-stone-100 dark:border-stone-800">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Cerca per titolo, autore o testo..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-700/35"
                />
              </div>
            </div>
            <div className="overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800 flex-1">
              {pickerResults.map(({song}) => {
                const subMeta = [
                  settings.showPage ? `p. ${song.page}` : null,
                  settings.showAuthor && song.authors.length > 0 ? song.authors.join(', ') : null,
                  settings.showKey && song.detectedKey ? `Ton. ${song.detectedKey}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <button
                    key={song.id}
                    type="button"
                    onClick={() => {
                      updateActive((sl) => ({
                        ...sl,
                        items: [...sl.items, {songId: song.id, note: '', transpose: 0}],
                      }));
                      showToast(`Aggiunto "${song.title}".`);
                    }}
                    className="w-full min-h-[56px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-teal-800/5 dark:hover:bg-teal-400/10 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-stone-900 dark:text-stone-100 truncate">
                        {song.title}
                      </p>
                      {subMeta && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums truncate">
                          {subMeta}
                        </p>
                      )}
                    </div>
                    <Plus className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
