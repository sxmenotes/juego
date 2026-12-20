import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, ZapOff } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const EventToast: React.FC = () => {
  const notifications = useGameStore((s) => s.notifications);
  const dismissNotification = useGameStore((s) => s.dismissNotification);

  if (notifications.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-[184px] left-2 z-30 flex w-[calc(100vw-88px)] max-w-[280px] flex-col gap-1.5 sm:bottom-[252px] sm:left-3 sm:w-72 sm:gap-2">
      {notifications.map((n) => {
        const border =
          n.tone === 'success'
            ? 'border-emerald-400/40'
            : n.tone === 'warning'
            ? 'border-amber-400/40'
            : n.tone === 'danger'
            ? 'border-rose-500/60'
            : 'border-cyan-400/35';

        const icon =
          n.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : n.tone === 'warning' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          ) : n.tone === 'danger' ? (
            <ZapOff className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-cyan-400" />
          );

        return (
          <div
            key={n.id}
            className={`pointer-events-auto glass-panel-strong flex items-start gap-2.5 rounded-xl border ${border} px-3 py-2.5 animate-slide-in-up`}
          >
            {icon}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-100">{n.title}</div>
              <div className="text-[11px] leading-snug text-slate-400">{n.message}</div>
            </div>
            <button
              type="button"
              onClick={() => dismissNotification(n.id)}
              className="rounded p-0.5 text-slate-500 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
