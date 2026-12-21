import React from 'react';
import { Flame, PowerOff } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const EmergencyControls: React.FC = () => {
  const rationingEnabled = useGameStore((s) => s.game.rationingEnabled);
  const overdriveHoursLeft = useGameStore((s) => s.game.overdriveHoursLeft);
  const overdriveCooldownHours = useGameStore((s) => s.game.overdriveCooldownHours);
  const toggleRationing = useGameStore((s) => s.toggleRationing);
  const triggerOverdrive = useGameStore((s) => s.triggerOverdrive);

  const overdriveActive = overdriveHoursLeft > 0;
  const overdriveReady = !overdriveActive && overdriveCooldownHours <= 0;

  return (
    <div className="pointer-events-auto fixed bottom-[102px] left-2 z-20 flex flex-col gap-1.5 sm:bottom-[132px] sm:left-3">
      <button
        type="button"
        data-testid="toggle-rationing-btn"
        onClick={toggleRationing}
        title="Racionamiento: -30% demanda, pero -4.5% Confianza/h y -45% ingresos"
        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold backdrop-blur-md transition sm:gap-2 sm:px-3 sm:py-2 sm:text-xs ${
          rationingEnabled
            ? 'border-rose-400 bg-rose-600/45 text-rose-50 shadow-lg shadow-rose-900/50 ring-1 ring-rose-400 animate-pulse-soft'
            : 'glass-panel text-slate-200 hover:border-rose-400/50 hover:bg-rose-500/15'
        }`}
      >
        <PowerOff className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${rationingEnabled ? 'text-rose-200' : 'text-rose-400'}`} />
        <div className="leading-tight">
          <div>{rationingEnabled ? 'Racion. ON' : 'Racionar'}</div>
          <div className={`hidden font-mono-num text-[9px] font-medium sm:block ${rationingEnabled ? 'text-rose-100/80' : 'text-slate-400'}`}>
            -30% Dem · -4.5% Conf/h
          </div>
        </div>
      </button>

      <button
        type="button"
        data-testid="trigger-overdrive-btn"
        onClick={triggerOverdrive}
        disabled={!overdriveReady}
        title="Overdrive (6h): +35% generación total, pero mantenimiento ×2"
        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold backdrop-blur-md transition sm:gap-2 sm:px-3 sm:py-2 sm:text-xs ${
          overdriveActive
            ? 'border-amber-400 bg-amber-500/35 text-amber-50 shadow-lg shadow-amber-900/50 ring-1 ring-amber-400'
            : overdriveReady
            ? 'glass-panel text-slate-200 hover:border-amber-400/50 hover:bg-amber-500/15'
            : 'glass-panel cursor-not-allowed opacity-55'
        }`}
      >
        <Flame className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${overdriveActive ? 'text-amber-200 animate-pulse-soft' : 'text-amber-400'}`} />
        <div className="leading-tight">
          <div>
            {overdriveActive
              ? `Overdr. ${overdriveHoursLeft.toFixed(1)}h`
              : overdriveReady
              ? 'Overdrive'
              : `Esp. ${overdriveCooldownHours.toFixed(0)}h`}
          </div>
          <div className={`hidden font-mono-num text-[9px] font-medium sm:block ${overdriveActive ? 'text-amber-100/80' : 'text-slate-400'}`}>
            +35% Gen · Mant ×2
          </div>
        </div>
      </button>
    </div>
  );
};
