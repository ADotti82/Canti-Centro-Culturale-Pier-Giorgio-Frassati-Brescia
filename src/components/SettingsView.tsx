import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {useState} from 'react';
import {getCollaboratorAreaUrl} from '../lib/cloudService';
import {forcePWAUpdate} from '../lib/pwaUpdate';
import {BASE_REPERTOIRE, buildExportRepertoireJson} from '../lib/songData';
import {DEFAULT_SETTINGS} from '../lib/storage';
import type {
  AccidentalPreference,
  DisplaySettings,
  EnrichedSong,
  LineSpacingMode,
  RepertoireMeta,
  ThemeMode,
} from '../lib/types';
import {PWAInstallButton} from './PWAInstallButton';

interface Props {
  settings: DisplaySettings;
  songs: EnrichedSong[];
  meta: RepertoireMeta;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => void;
  onResetSettings: () => void;
  onRefreshRepertoire: () => Promise<void>;
  onOpenAdmin: () => void;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({label, description, checked, onChange}: ToggleRowProps) {
  return (
    <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
      <div className="min-w-0">
        <p className="text-sm font-medium text-stone-900 dark:text-stone-100">{label}</p>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-teal-800 dark:bg-teal-500' : 'bg-stone-300 dark:bg-stone-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}

export function SettingsView({
  settings,
  songs,
  meta,
  onUpdateSettings,
  onResetSettings,
  onRefreshRepertoire,
  onOpenAdmin,
}: Props) {
  const [showAnomalies, setShowAnomalies] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);
  const [copiedCollabLink, setCopiedCollabLink] = useState(false);

  const handleCopyCollaboratorLink = async () => {
    const url = getCollaboratorAreaUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCollabLink(true);
      setTimeout(() => setCopiedCollabLink(false), 2600);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedCollabLink(true);
        setTimeout(() => setCopiedCollabLink(false), 2600);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleForceUpdate = async () => {
    if (!navigator.onLine) {
      setUpdateNotice('Sei offline: riconnettiti a Internet per scaricare eventuali aggiornamenti.');
      return;
    }
    setUpdatingApp(true);
    setUpdateNotice('Sincronizzazione canti e svuotamento cache in corso…');
    try {
      await onRefreshRepertoire();
      await forcePWAUpdate();
    } catch {
      setUpdatingApp(false);
      setUpdateNotice('Impossibile completare l’aggiornamento in questo momento. Riprova tra poco.');
    }
  };

  const handleDownloadFullRepertoire = () => {
    const exported = buildExportRepertoireJson(BASE_REPERTOIRE, songs);
    const blob = new Blob([JSON.stringify(exported, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `il_popolo_canta_v${meta.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-8 max-w-3xl">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-stone-900 dark:text-stone-50">
            Impostazioni
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Personalizza la lettura dei canti. Le preferenze sono salvate sul dispositivo.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetSettings}
          className="min-h-[40px] px-3 rounded-xl border border-stone-200 dark:border-stone-800 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Predefinite
        </button>
      </div>

      {/* Prominent Mobile App Installation Section */}
      <PWAInstallButton variant="settings" />

      {/* Force App & Repertoire Update */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
              Aggiornamento app e repertorio
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
              Forza il controllo di una nuova versione, svuota la cache e ricarica i canti aggiornati senza perdere i tuoi preferiti e le tue scalette.
            </p>
          </div>
          <button
            type="button"
            disabled={updatingApp}
            onClick={() => void handleForceUpdate()}
            className="min-h-[46px] px-4 rounded-xl border border-teal-800/30 dark:border-teal-400/30 bg-teal-800/10 dark:bg-teal-400/15 hover:bg-teal-800/15 dark:hover:bg-teal-400/20 text-teal-900 dark:text-teal-200 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${updatingApp ? 'animate-spin' : ''}`} />
            {updatingApp ? 'Aggiornamento…' : 'Forza aggiornamento'}
          </button>
        </div>
        {updateNotice && (
          <p
            role="status"
            className="text-xs text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-[#0d1517] rounded-xl px-3.5 py-2.5 border border-stone-200/80 dark:border-stone-800"
          >
            {updateNotice}
          </p>
        )}
      </section>

      {/* Appearance & Typography */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Aspetto e leggibilità
        </h2>

        {/* Theme Selector */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-900 dark:text-stone-100">Tema interfaccia</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {id: 'light', label: 'Chiaro', icon: Sun},
                {id: 'dark', label: 'Scuro', icon: Moon},
                {id: 'system', label: 'Sistema', icon: Monitor},
              ] as {id: ThemeMode; label: string; icon: typeof Sun}[]
            ).map(({id, label, icon: Icon}) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({theme: id})}
                className={`min-h-[46px] rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  settings.theme === id
                    ? 'border-teal-800 bg-teal-800 text-white dark:border-teal-500 dark:bg-teal-600'
                    : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-stone-700 dark:text-stone-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Font Size Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="font-size-range" className="text-sm font-medium text-stone-900 dark:text-stone-100">
              Dimensione del testo
            </label>
            <span className="text-xs font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
              {settings.fontSize}px {settings.fontSize === DEFAULT_SETTINGS.fontSize ? '(predefinita)' : ''}
            </span>
          </div>
          <input
            id="font-size-range"
            type="range"
            min={14}
            max={28}
            step={1}
            value={settings.fontSize}
            onChange={(e) => onUpdateSettings({fontSize: Number(e.target.value)})}
            className="w-full accent-teal-800 dark:accent-teal-400 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-stone-400">
            <span>Piccolo (14px)</span>
            <span>Medio (17px)</span>
            <span>Grande (28px)</span>
          </div>
        </div>

        {/* Line Spacing */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-900 dark:text-stone-100">Spaziatura delle righe</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {id: 'compact', label: 'Compatta'},
                {id: 'normal', label: 'Normale'},
                {id: 'relaxed', label: 'Ampia'},
              ] as {id: LineSpacingMode; label: string}[]
            ).map(({id, label}) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({lineSpacing: id})}
                className={`min-h-[44px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  settings.lineSpacing === id
                    ? 'border-teal-800 bg-teal-800 text-white dark:border-teal-500 dark:bg-teal-600'
                    : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-stone-700 dark:text-stone-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Accidental Notation Preference */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-900 dark:text-stone-100">
            Alterazioni nella trasposizione accordi
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {id: 'auto', label: 'Automatico'},
                {id: 'sharp', label: 'Diesis (#)'},
                {id: 'flat', label: 'Bemolli (♭)'},
              ] as {id: AccidentalPreference; label: string}[]
            ).map(({id, label}) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({accidentalPreference: id})}
                className={`min-h-[44px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                  settings.accidentalPreference === id
                    ? 'border-teal-800 bg-teal-800 text-white dark:border-teal-500 dark:bg-teal-600'
                    : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] text-stone-700 dark:text-stone-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Independent Display Toggles */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2">
          Elementi visibili nel canto
        </h2>
        <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
          <ToggleRow
            label="Accordi musicali"
            description="Visualizza gli accordi in notazione italiana sopra le righe del testo."
            checked={settings.showChords}
            onChange={(v) => onUpdateSettings({showChords: v})}
          />
          <ToggleRow
            label="Numero di pagina (opzionale)"
            description="Mostra il riferimento di pagina del libretto cartaceo (nascosto per impostazione predefinita)."
            checked={settings.showPage}
            onChange={(v) => onUpdateSettings({showPage: v})}
          />
          <ToggleRow
            label="Autore"
            description="Mostra il nome dell’autore o della fonte quando presente."
            checked={settings.showAuthor}
            onChange={(v) => onUpdateSettings({showAuthor: v})}
          />
          <ToggleRow
            label="Tonalità"
            description="Mostra la tonalità ricavata dagli accordi del canto (aggiornata in trasposizione)."
            checked={settings.showKey}
            onChange={(v) => onUpdateSettings({showKey: v})}
          />
          <ToggleRow
            label="Categoria"
            description="Mostra la categoria liturgica quando associata al canto."
            checked={settings.showCategory}
            onChange={(v) => onUpdateSettings({showCategory: v})}
          />
          <ToggleRow
            label="Lingua"
            description="Mostra la lingua del canto nell’intestazione e nell’elenco."
            checked={settings.showLanguage}
            onChange={(v) => onUpdateSettings({showLanguage: v})}
          />
          <ToggleRow
            label="Traduzione"
            description="Mostra la traduzione italiana nei canti in lingua straniera quando disponibile."
            checked={settings.showTranslation}
            onChange={(v) => onUpdateSettings({showTranslation: v})}
          />
        </div>
      </section>

      {/* Collaborators & Admin */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 space-y-3">
        <button
          type="button"
          onClick={onOpenAdmin}
          className="w-full flex items-center justify-between gap-4 hover:opacity-90 transition-opacity cursor-pointer text-left"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                Area Collaboratori e Amministratori
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Accedi con Google per proporre correzioni, approvare modifiche e gestire il repertorio.
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
        </button>

        <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Link diretto da inviare ai collaboratori (<code className="font-mono">?area=collaboratori</code>)
          </p>
          <button
            type="button"
            onClick={() => void handleCopyCollaboratorLink()}
            className="min-h-[38px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0d1517] hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedCollabLink ? (
              <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedCollabLink ? 'Link copiato' : 'Copia link collaboratori'}
          </button>
        </div>
      </section>

      {/* Repertoire Data Quality & Export */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-sm text-stone-900 dark:text-stone-100">
              Dati del repertorio e anomalie OCR
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
              Schema v{BASE_REPERTOIRE.schemaVersion} · Fonte: {BASE_REPERTOIRE.source} · {songs.length} canti ·{' '}
              {BASE_REPERTOIRE.ocrWarnings.length} segnalazioni OCR
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadFullRepertoire}
            className="min-h-[40px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Esporta JSON completo
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAnomalies((v) => !v)}
          className="w-full min-h-[44px] px-4 rounded-xl bg-stone-50 dark:bg-[#0d1517] border border-stone-200/80 dark:border-stone-800 flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            Visualizza correzioni OCR ({BASE_REPERTOIRE.ocrCorrections.length}) e segnalazioni ({BASE_REPERTOIRE.ocrWarnings.length})
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform ${showAnomalies ? 'rotate-180' : ''}`} />
        </button>

        {showAnomalies && (
          <div className="space-y-4 text-xs text-stone-600 dark:text-stone-300 pt-1">
            <div>
              <p className="font-semibold text-stone-800 dark:text-stone-200 mb-1.5">
                Correzioni OCR registrate nel file sorgente
              </p>
              <ul className="space-y-1 list-disc list-inside">
                {BASE_REPERTOIRE.ocrCorrections.map((c, idx) => (
                  <li key={idx}>
                    <strong>{c.context}:</strong> “{c.original}” → “{c.corrected}”
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-stone-800 dark:text-stone-200 mb-1.5">
                Segnalazioni OCR da verificare ({BASE_REPERTOIRE.ocrWarnings.length})
              </p>
              <ul className="space-y-1.5 max-h-60 overflow-y-auto pr-2 list-disc list-inside">
                {BASE_REPERTOIRE.ocrWarnings.map((w, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {w}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* User Guide: How the App Works */}
      <section className="rounded-3xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-3">
        <button
          type="button"
          onClick={() => setShowDocs((v) => !v)}
          className="w-full flex items-center justify-between text-left cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 font-semibold text-sm text-stone-900 dark:text-stone-100">
            <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Guida all’uso dell’app
          </span>
          <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${showDocs ? 'rotate-180' : ''}`} />
        </button>

        {showDocs && (
          <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-4 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                1. Cercare e sfogliare i canti
              </h3>
              <p>
                Dalla schermata <strong>Home</strong> o dalla sezione <strong>Repertorio</strong> puoi cercare qualsiasi canto scrivendo una parola del titolo, il nome dell’autore o una frase del testo, senza doverti preoccupare di accenti o maiuscole. Puoi anche filtrare i canti per lingua, mostrare solo quelli con gli accordi e scegliere l’ordinamento alfabetico o per autore.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                2. Leggere il canto e cambiare tonalità
              </h3>
              <p>
                Aprendo un canto puoi attivare o nascondere gli accordi con un tocco e ingrandire o ridurre il testo (<strong>A− / A+</strong>). Se suoni uno strumento, usa i tasti <strong>−</strong> e <strong>+</strong> per trasportare gli accordi di semitono in semitono (in notazione italiana DO RE MI FA SOL LA SI), scegliere tra diesis (<strong>#</strong>) e bemolli (<strong>♭</strong>) o tornare subito alla tonalità originale.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                3. Preferiti e lettura su misura
              </h3>
              <p>
                Tocca l’icona del <strong>cuore</strong> in un canto per aggiungerlo ai tuoi <strong>Preferiti</strong> personali, sempre a portata di mano sul dispositivo. Qui in <strong>Impostazioni</strong> puoi decidere cosa mostrare (accordi, autore, tonalità, traduzione nei canti stranieri, numero di pagina opzionale), regolare la spaziatura delle righe e scegliere tra tema chiaro, scuro o automatico.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                4. Scalette e condivisione con il coro
              </h3>
              <p>
                Nella sezione <strong>Scalette</strong> puoi preparare l’elenco dei canti per una Messa, un incontro o una veglia: aggiungi i canti dal repertorio, riordinali con le frecce e scrivi brevi note per ogni momento (es. Ingresso, Offertorio, Comunione). Tocca <strong>Condividi scaletta</strong> per inviare un link autonomo riconosciuto direttamente dall’app (anche offline e senza accesso), oppure usa <strong>Apri da link</strong> o i file JSON.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                5. Modalità Celebrazione
              </h3>
              <p>
                Sia da un singolo canto sia da una scaletta puoi avviare la <strong>Modalità Celebrazione</strong>: apre una schermata scura a tutto schermo, priva di distrazioni, con testo molto grande e accordi ben visibili a distanza, permettendoti di passare rapidamente al canto precedente o successivo.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                6. Accordatore integrato
              </h3>
              <p>
                Dalla voce <strong>Accorda</strong> nella barra inferiore puoi accordare la chitarra (Standard, Drop D, Mezzo tono sotto, DADGAD, Open G) o qualsiasi altro strumento in modalità <strong>Cromatico libero</strong> usando il microfono del telefono. Puoi anche ascoltare i <strong>toni di riferimento</strong> a orecchio o usarli come diapason per dare la nota iniziale al coro, passando liberamente tra notazione <strong>DO RE MI</strong> e <strong>C D E</strong>.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 mb-1">
                7. Uso offline e aggiornamenti
              </h3>
              <p>
                Una volta installata sul telefono tramite il tasto in alto, <strong>Il popolo canta</strong> funziona anche senza connessione a Internet, così puoi usarla tranquillamente in chiesa o durante i ritiri. Quando vuoi assicurarti di avere le ultime correzioni ai canti o le novità dell’app, tocca <strong>Forza aggiornamento</strong> in questa schermata: i tuoi preferiti e le tue scalette resteranno al sicuro.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
