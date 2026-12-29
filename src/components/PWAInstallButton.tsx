import {useState} from 'react';
import {Check, Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface Props {
  variant?: 'card' | 'compact';
}

export function PWAInstallButton({variant = 'compact'}: Props) {
  const {canPrompt, isInstalled, isIOS, promptInstall} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-4 text-sm text-teal-900 dark:text-teal-200">
        <Check className="w-5 h-5 shrink-0 text-teal-700 dark:text-teal-400" />
        <span>App installata sul dispositivo e disponibile offline.</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (canPrompt) {
      await promptInstall();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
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
            {canPrompt ? 'Installa ora' : 'Come installare'}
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
          aria-label="Guida installazione app"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-800 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                Installa sul tuo dispositivo
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                aria-label="Chiudi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-4 text-sm text-stone-700 dark:text-stone-300">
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
              ) : (
                <>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                    <p className="font-semibold text-stone-900 dark:text-stone-100 mb-1.5">
                      Su Android (Chrome / Edge)
                    </p>
                    <p className="text-xs leading-relaxed">
                      Apri il menu del browser (tre puntini in alto a destra) e scegli <strong>Installa app</strong> oppure <strong>Aggiungi a schermata Home</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                    <p className="font-semibold text-stone-900 dark:text-stone-100 mb-1.5">
                      Su iPhone e iPad (Safari)
                    </p>
                    <p className="text-xs leading-relaxed">
                      Tocca <strong>Condividi</strong> e seleziona <strong>Aggiungi alla schermata Home</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 p-4 border border-stone-200 dark:border-stone-800">
                    <p className="font-semibold text-stone-900 dark:text-stone-100 mb-1.5">
                      Su Computer (Chrome / Edge)
                    </p>
                    <p className="text-xs leading-relaxed">
                      Clicca l’icona di installazione nella barra degli indirizzi per avviare il canzoniere come applicazione dedicata.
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
