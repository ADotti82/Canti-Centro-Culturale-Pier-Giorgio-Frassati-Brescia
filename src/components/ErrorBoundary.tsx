import React from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  State
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Si è verificato un errore imprevisto nell’applicazione.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        readable = `Operazione non consentita o errore di sincronizzazione: ${parsed.error}`;
      }
    } catch {
      if (error.message) readable = error.message;
    }
    return {hasError: true, message: readable};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-stone-50 dark:bg-[#0d1517] text-stone-900 dark:text-stone-100">
          <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131e21] p-6 shadow-sm">
            <div className="flex items-center gap-3 text-amber-700 dark:text-amber-400 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-xl font-semibold">
                Imprevisto durante l’esecuzione
              </h1>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed mb-5">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-900 text-white font-medium text-sm px-4 py-2.5 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Ricarica applicazione
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
