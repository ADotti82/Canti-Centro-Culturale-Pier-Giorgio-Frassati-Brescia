import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Share2,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {
  buildShareChannels,
  copyTextToClipboard,
  tryNativeShareOnly,
  type SharePayload,
} from '../lib/share';

interface Props {
  payload: SharePayload;
  onClose: () => void;
}

export function ShareSheetModal({payload, onClose}: Props) {
  const [copied, setCopied] = useState(false);
  const [nativeNotice, setNativeNotice] = useState<string | null>(null);

  const channels = useMemo(() => buildShareChannels(payload), [payload]);
  const hasNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(payload.url);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    }
  };

  const handleRetryNative = async () => {
    setNativeNotice(null);
    const result = await tryNativeShareOnly(payload);
    if (result === 'shared' || result === 'cancelled') {
      onClose();
    } else {
      setNativeNotice(
        'Il menu di sistema è bloccato da questo browser o anteprima: scegli una delle opzioni qui sopra oppure copia il link.',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Condividi"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131e21] border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden pb-safe">
        <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-800/10 dark:bg-teal-400/15 text-teal-800 dark:text-teal-300 flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-50 leading-tight">
                Condividi
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                {payload.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi menu condivisione"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={channels.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="min-h-[50px] px-4 rounded-2xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/70 dark:bg-[#0d1517] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:border-emerald-300 dark:hover:border-emerald-800 text-stone-800 dark:text-stone-100 text-sm font-medium inline-flex items-center gap-2.5 transition-colors"
            >
              <MessageCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              WhatsApp
            </a>

            <a
              href={channels.telegram}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="min-h-[50px] px-4 rounded-2xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/70 dark:bg-[#0d1517] hover:bg-sky-50 dark:hover:bg-sky-950/30 hover:border-sky-300 dark:hover:border-sky-800 text-stone-800 dark:text-stone-100 text-sm font-medium inline-flex items-center gap-2.5 transition-colors"
            >
              <Send className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
              Telegram
            </a>

            <a
              href={channels.email}
              onClick={onClose}
              className="min-h-[50px] px-4 rounded-2xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/70 dark:bg-[#0d1517] hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-medium inline-flex items-center gap-2.5 transition-colors"
            >
              <Mail className="w-4 h-4 text-teal-800 dark:text-teal-300 shrink-0" />
              Email
            </a>

            <a
              href={channels.sms}
              onClick={onClose}
              className="min-h-[50px] px-4 rounded-2xl border border-stone-200 dark:border-stone-700/80 bg-stone-50/70 dark:bg-[#0d1517] hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-medium inline-flex items-center gap-2.5 transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-stone-600 dark:text-stone-300 shrink-0" />
              Messaggi
            </a>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={payload.url}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Link da condividere"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-stone-50 dark:bg-[#0d1517] border border-stone-200 dark:border-stone-700 text-xs font-chords text-stone-700 dark:text-stone-200"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="min-h-[42px] px-4 rounded-xl bg-teal-800 hover:bg-teal-900 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copiato' : 'Copia link'}
              </button>
            </div>

            {hasNativeShare && (
              <button
                type="button"
                onClick={() => void handleRetryNative()}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                Apri menu di sistema del dispositivo
              </button>
            )}

            {nativeNotice && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                {nativeNotice}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
