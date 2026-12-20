import React from 'react';
import { AlertTriangle, Award, Scale } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const DecisionModal: React.FC = () => {
  const activeEvent = useGameStore((s) => s.game.activeEvent);
  const cash = useGameStore((s) => s.game.cash);
  const resolveEvent = useGameStore((s) => s.resolveEvent);

  if (!activeEvent) return null;

  const badgeIcon =
    activeEvent.category === 'opportunity' ? (
      <Award className="h-5 w-5 text-emerald-400" />
    ) : activeEvent.category === 'risk' ? (
      <AlertTriangle className="h-5 w-5 text-amber-400" />
    ) : (
      <Scale className="h-5 w-5 text-cyan-400" />
    );

  const badgeText =
    activeEvent.category === 'opportunity'
      ? 'Oportunidad'
      : activeEvent.category === 'risk'
      ? 'Alerta Operativa'
      : 'Decisión Ejecutiva';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm animate-fade-in sm:p-4">
      <div className="glass-panel-strong max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-cyan-400/35 p-5 shadow-2xl custom-scroll sm:p-6">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
          {badgeIcon}
          <span>{badgeText}</span>
        </div>

        <h2 className="font-display mt-3 text-xl font-bold text-slate-50">
          {activeEvent.title}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          {activeEvent.description}
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          {activeEvent.choices.map((c) => {
            const cantAfford = Boolean(c.cashDelta && c.cashDelta < 0 && cash < Math.abs(c.cashDelta));
            const style =
              c.tone === 'emerald'
                ? 'border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100'
                : c.tone === 'amber'
                ? 'border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100'
                : c.tone === 'cyan'
                ? 'border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100'
                : 'border-slate-600/50 bg-slate-800/70 hover:bg-slate-700/70 text-slate-200';

            return (
              <button
                key={c.id}
                type="button"
                disabled={cantAfford}
                onClick={() => resolveEvent(c.id)}
                className={`w-full rounded-xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${style}`}
              >
                <div className="text-sm font-bold">{c.label}</div>
                <div className="mt-0.5 text-xs text-slate-300/90">{c.summary}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
