import {useState} from 'react';
import {Check, Copy, Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface Props {
  variant?: 'card' | 'compact' | 'settings';
}

export function PWAInstallButton({variant = 'compact'}: Props) {
  const {canPrompt, isInstalled, isIOS, isAndroid, isInIframe, promptInstall} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      // Ignore clipboard restriction
    }
  };

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-4 text-sm text-teal-900 dark:text-teal-200">
        <Check className="w-5 h-5 shrink-0 text-teal-700 dark:text-teal-400" />
        <span>App già installata su questo dispositivo e pronta all’uso offline.</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (canPrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        setInstallFeedback('Installazione avviata! Troverai l’icona nella schermata Home.');
      } else if (outcome === 'dismissed') {
        setInstallFeedback('Installazione annullata. Puoi riprovare quando vuoi da questo pulsante.');
      }
      setTimeout(() => setInstallFeedback(null), 4000);
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'settings' ? (
        <section className="rounded-3xl border border-teal-800/20 dark:border-teal-400/25 bg-white dark:bg-[#131e21] p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-teal-800/10 dark:bg-teal-400/15 text-teal-800 dark:text-teal-300 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-base text-stone-900 dark:text-stone-50">
                Installa l’app su smartphone
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 leading-relaxed">
                Aggiungi <strong>Canti della Comunità</strong> alla schermata Home del telefono per aprirla a schermo intero e consultare tutti i 253 canti anche senza connessione.
              </p>
            </div>
          </div>

          {installFeedback && (
            <div
              role="status"
              className="rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 px-3.5 py-2.5 text-xs text-teal-900 dark:text-teal-200"
            >
              {installFeedback}
            </div>
          )}

          <button
            type="button"
            onClick={handleClick}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {canPrompt
              ? 'Installa app sul dispositivo'
              : isIOS
                ? 'Installa su iPhone / iPad'
                : 'Installa app su mobile'}
          </button>
        </section>
      ) : variant === 'card' ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-800/10 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-stone-900 dark:text-stone-100 text-sm">
                Installa Canti della Comunità
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5 leading-relaxed">
                Usalo come app nativa su telefono, tablet o computer, anche senza connessione a Internet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {canPrompt ? 'Installa ora' : 'Installa su mobile'}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-teal-800/20 dark:border-teal-400/25 bg-teal-800/5 dark:bg-teal-400/10 text-teal-900 dark:text-teal-200 hover:bg-teal-800/10 dark:hover:bg-teal-400/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Installa app
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Installazione su smartphone"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                Installa sul tuo smartphone
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                aria-label="Chiudi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-sm text-stone-700 dark:text-stone-300">
              {isInIframe && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3.5 border border-amber-200 dark:border-amber-800/60 space-y-2">
                  <p className="text-xs leading-relaxed text-amber-950 dark:text-amber-200">
                    Stai visualizzando l’app dentro un’anteprima: per avviare l’installazione diretta sul telefono, apri il link direttamente nel browser (Chrome su Android o Safari su iPhone).
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="min-h-[38px] px-3 rounded-lg bg-amber-900/10 dark:bg-amber-400/15 text-amber-950 dark:text-amber-100 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUrl ? 'Link copiato' : 'Copia link dell’app'}
                  </button>
                </div>
              )}

              {isIOS ? (
                <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                  <p className="font-semibold text-stone-900 dark:text-stone-100 mb-2 flex items-center gap-2">
                    <Share className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    Su iPhone e iPad (Safari)
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
                    <li>Tocca l’icona <strong>Condividi</strong> nella barra di Safari.</li>
                    <li>Scorri e seleziona <strong>Aggiungi alla schermata Home</strong>.</li>
                    <li>Tocca <strong>Aggiungi</strong> in alto a destra.</li>
                  </ol>
                </div>
              ) : isAndroid ? (
                <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                  <p className="font-semibold text-stone-900 dark:text-stone-100 mb-2">
                    Su Android (Chrome / Edge / Samsung Internet)
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
                    <li>Tocca il menu del browser (<strong>⋮</strong> in alto a destra).</li>
                    <li>Seleziona <strong>Installa app</strong> oppure <strong>Aggiungi a schermata Home</strong>.</li>
                    <li>Conferma toccando <strong>Installa</strong>.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                    <p className="font-semibold text-stone-900 dark:text-stone-100 mb-1.5">
                      Su Android (Chrome / Edge)
                    </p>
                    <p className="text-xs leading-relaxed">
                      Apri il link sul telefono con Chrome, tocca il pulsante <strong>Installa app</strong> oppure il menu (⋮) → <strong>Installa app</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                    <p className="font-semibold text-stone-900 dark:text-stone-100 mb-1.5">
                      Su iPhone e iPad (Safari)
                    </p>
                    <p className="text-xs leading-relaxed">
                      Apri il link in Safari, tocca <strong>Condividi</strong> e seleziona <strong>Aggiungi alla schermata Home</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-teal-800 hover:bg-teal-900 text-white font-medium text-sm transition-colors cursor-pointer"
            >
              Ho capito
            </button>
          </div>
        </div>
      )}
    </>
  );
}
