import React, { useState } from 'react';
import { Award, CheckCircle2, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const MissionBanner: React.FC = () => {
  const missions = useGameStore((s) => s.game.missions);
  const claimMission = useGameStore((s) => s.claimMission);
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );

  const current = missions.find((m) => !m.claimed);
  const completedCount = missions.filter((m) => m.claimed).length;

  if (!current) return null;

  return (
    <div className="pointer-events-auto fixed left-2 top-[102px] z-20 w-56 animate-slide-in-up sm:left-3 sm:w-64 lg:top-20">
      <div className="glass-panel overflow-hidden rounded-xl border-cyan-500/20">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2 text-left transition hover:bg-slate-800/40"
        >
          <div className="flex items-center gap-2">
            <Award className={`h-4 w-4 ${current.completed ? 'text-emerald-400' : 'text-cyan-400'}`} />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Objetivo {completedCount + 1}/{missions.length}
            </span>
          </div>
          {collapsed ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        {!collapsed && (
          <div className="border-t border-slate-700/50 px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-slate-100">{current.title}</div>
              {current.completed && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-400">
              {current.description}
            </p>
            <div className="mt-2.5 flex items-center justify-between">
              <span className="font-mono-num text-[11px] font-semibold text-amber-300">
                +${current.rewardCash}
                {current.rewardRP > 0 && ` · +${current.rewardRP} I+D`}
              </span>
              {current.completed && (
                <button
                  type="button"
                  onClick={() => claimMission(current.id)}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-md shadow-emerald-500/30 transition hover:bg-emerald-400"
                >
                  <Sparkles className="h-3 w-3" />
                  Reclamar
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
