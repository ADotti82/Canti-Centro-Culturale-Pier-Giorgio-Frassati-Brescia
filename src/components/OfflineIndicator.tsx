import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print bg-amber-950/90 text-amber-100 text-xs px-4 py-2 flex items-center justify-center gap-2 border-b border-amber-800/60"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Modalità offline attiva — tutti i canti salvati restano consultabili.</span>
    </div>
  );
}
