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
    <div className="pointer-events-auto fixed bottom-[132px] left-3 z-20 flex flex-col gap-1.5">
      <button
        type="button"
        onClick={toggleRationing}
        title="Racionamiento: -30% demanda, pero -4.5% Confianza/h y -45% ingresos"
        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold backdrop-blur-md transition ${
          rationingEnabled
            ? 'border-rose-400 bg-rose-600/45 text-rose-50 shadow-lg shadow-rose-900/50 ring-1 ring-rose-400 animate-pulse-soft'
            : 'glass-panel text-slate-200 hover:border-rose-400/50 hover:bg-rose-500/15'
        }`}
      >
        <PowerOff className={`h-4 w-4 ${rationingEnabled ? 'text-rose-200' : 'text-rose-400'}`} />
        <div className="leading-tight">
          <div>{rationingEnabled ? 'Racionamiento ACTIVO' : 'Racionamiento'}</div>
          <div className={`font-mono-num text-[9px] font-medium ${rationingEnabled ? 'text-rose-100/80' : 'text-slate-400'}`}>
            -30% Dem · -4.5% Conf/h
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={triggerOverdrive}
        disabled={!overdriveReady}
        title="Overdrive (6h): +35% generación total, pero mantenimiento ×2"
        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold backdrop-blur-md transition ${
          overdriveActive
            ? 'border-amber-400 bg-amber-500/35 text-amber-50 shadow-lg shadow-amber-900/50 ring-1 ring-amber-400'
            : overdriveReady
            ? 'glass-panel text-slate-200 hover:border-amber-400/50 hover:bg-amber-500/15'
            : 'glass-panel cursor-not-allowed opacity-55'
        }`}
      >
        <Flame className={`h-4 w-4 ${overdriveActive ? 'text-amber-200 animate-pulse-soft' : 'text-amber-400'}`} />
        <div className="leading-tight">
          <div>
            {overdriveActive
              ? `Overdrive ${overdriveHoursLeft.toFixed(1)}h`
              : overdriveReady
              ? 'Overdrive (6h)'
              : `Enfriando ${overdriveCooldownHours.toFixed(0)}h`}
          </div>
          <div className={`font-mono-num text-[9px] font-medium ${overdriveActive ? 'text-amber-100/80' : 'text-slate-400'}`}>
            +35% Gen · Mant ×2
          </div>
        </div>
      </button>
    </div>
  );
};
