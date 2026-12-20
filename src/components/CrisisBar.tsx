import React from 'react';
import { AlertTriangle, Clock, ShieldAlert, Wrench } from 'lucide-react';
import { getCrisisIntensity } from '../engine/simulation';
import { useGameStore } from '../store/useGameStore';

export const CrisisBar: React.FC = () => {
  const crisis = useGameStore((s) => s.game.activeCrisis);
  const cash = useGameStore((s) => s.game.cash);
  const unlockedTechIds = useGameStore((s) => s.game.unlockedTechIds);
  const payCrisisRepair = useGameStore((s) => s.payCrisisRepair);

  if (!crisis) return null;

  const isWarning = crisis.phase === 'warning';
  const intensity = getCrisisIntensity(crisis);
  const intensityPct = Math.round(intensity * 100);
  const discount = unlockedTechIds.includes('cyber_firewall') ? 0.65 : 1;
  const repairCost = crisis.repairCost ? Math.round(crisis.repairCost * discount) : undefined;

  const mods: string[] = [];
  if (crisis.demandMult) mods.push(`Dem. +${Math.round((crisis.demandMult - 1) * 100)}%`);
  if (crisis.solarMult !== undefined) mods.push(`Solar ${Math.round(crisis.solarMult * 100)}%`);
  if (crisis.windMult !== undefined) mods.push(`Eólica ${Math.round(crisis.windMult * 100)}%`);
  if (crisis.hydroMult !== undefined) mods.push(`Hidro ${Math.round(crisis.hydroMult * 100)}%`);
  if (crisis.genMult !== undefined) mods.push(`Gen. -${Math.round((1 - crisis.genMult) * 100)}%`);
  if (crisis.upkeepMult) mods.push(`Mant. ×${crisis.upkeepMult}`);
  if (crisis.importCapMW !== undefined) mods.push(`Interc. máx ${crisis.importCapMW} MW`);
  if (crisis.batteryLock) mods.push('Baterías bloqueadas');

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[102px] z-25 flex justify-center px-2 animate-slide-in-up sm:px-3 lg:top-[74px]">
      <div
        className={`pointer-events-auto glass-panel-strong flex max-w-3xl flex-wrap items-center gap-2 rounded-2xl border px-3 py-1.5 shadow-xl sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-2 ${
          isWarning
            ? 'border-amber-400/70 bg-amber-950/75 shadow-amber-900/30'
            : 'border-rose-500/70 bg-rose-950/75 shadow-rose-900/40'
        }`}
      >
        {isWarning ? (
          <Clock className="h-5 w-5 shrink-0 text-amber-300 animate-pulse-soft" />
        ) : (
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400 animate-pulse-soft" />
        )}

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isWarning
                  ? 'bg-amber-400/25 text-amber-200'
                  : 'bg-rose-500/30 text-rose-100'
              }`}
            >
              {isWarning ? `Aviso · llega en ${crisis.warningHoursLeft.toFixed(1)}h` : `En curso · ${crisis.hoursLeft.toFixed(1)}h (${intensityPct}%)`}
            </span>
            <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-50">
              {crisis.title}
            </span>
            {mods.map((m) => (
              <span
                key={m}
                className="font-mono-num rounded bg-slate-950/65 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                {m}
              </span>
            ))}
            {(crisis.buildingsDamaged ?? 0) > 0 && (
              <span className="flex items-center gap-1 rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                <ShieldAlert className="h-3 w-3" /> {crisis.buildingsDamaged} dañadas
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-200/90">
            {isWarning ? `Prepárate: ${crisis.prepTip}` : crisis.description}
          </div>
        </div>

        {!isWarning && repairCost !== undefined && (
          <button
            type="button"
            disabled={cash < repairCost}
            onClick={payCrisisRepair}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-md transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Wrench className="h-3.5 w-3.5" />
            Mitigar (${repairCost})
          </button>
        )}
      </div>
    </div>
  );
};
