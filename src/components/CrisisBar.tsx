import React from 'react';
import { AlertTriangle, Wrench } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const CrisisBar: React.FC = () => {
  const crisis = useGameStore((s) => s.game.activeCrisis);
  const cash = useGameStore((s) => s.game.cash);
  const payCrisisRepair = useGameStore((s) => s.payCrisisRepair);

  if (!crisis) return null;

  const mods: string[] = [];
  if (crisis.demandMult) mods.push(`Dem. +${Math.round((crisis.demandMult - 1) * 100)}%`);
  if (crisis.solarMult !== undefined) mods.push(`Solar ${Math.round(crisis.solarMult * 100)}%`);
  if (crisis.windMult !== undefined) mods.push(`Eólica ${Math.round(crisis.windMult * 100)}%`);
  if (crisis.genMult !== undefined) mods.push(`Gen. -${Math.round((1 - crisis.genMult) * 100)}%`);
  if (crisis.upkeepMult) mods.push(`Mant. ×${crisis.upkeepMult}`);
  if (crisis.importCapMW !== undefined) mods.push(`Interc. máx ${crisis.importCapMW} MW`);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[74px] z-25 flex justify-center px-3 animate-slide-in-up">
      <div className="pointer-events-auto glass-panel-strong flex max-w-2xl items-center gap-3 rounded-2xl border border-rose-500/60 bg-rose-950/70 px-4 py-2 shadow-xl shadow-rose-900/40">
        <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400 animate-pulse-soft" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-rose-200">
              {crisis.title}
            </span>
            <span className="font-mono-num rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-100">
              {crisis.hoursLeft.toFixed(1)}h
            </span>
            {mods.map((m) => (
              <span
                key={m}
                className="font-mono-num rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                {m}
              </span>
            ))}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-rose-100/80">{crisis.description}</div>
        </div>

        {crisis.repairCost !== undefined && (
          <button
            type="button"
            disabled={cash < crisis.repairCost}
            onClick={payCrisisRepair}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-md transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Wrench className="h-3.5 w-3.5" />
            Reparar (${crisis.repairCost})
          </button>
        )}
      </div>
    </div>
  );
};
