import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      dir="rtl"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg border border-amber-400/40"
    >
      <WifiOff className="w-4 h-4 shrink-0 animate-pulse" />
      <span>وضع عدم الاتصال — يعمل التطبيق الآن من البيانات المخزنة محلياً على جهازك</span>
    </div>
  );
};
