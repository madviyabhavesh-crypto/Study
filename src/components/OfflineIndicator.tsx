import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(4.75rem,calc(env(safe-area-inset-top)+4rem))] z-30 flex justify-center px-3"
    >
      <div className="flex items-center gap-2 rounded-xl border border-amber-400/55 bg-[#041442]/92 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md">
        <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        <span>Offline Mode — Cached shell &amp; history active</span>
      </div>
    </div>
  );
};
