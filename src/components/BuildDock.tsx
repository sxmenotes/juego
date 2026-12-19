import React, { useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { BUILDING_ORDER, BUILDINGS } from '../data/buildings';
import { TECH_MAP } from '../data/techTree';
import { useGameStore } from '../store/useGameStore';
import { BuildingType } from '../types/game';
import { BuildingIcon } from './Icons';

export const BuildDock: React.FC = () => {
  const cash = useGameStore((s) => s.game.cash);
  const unlockedTechIds = useGameStore((s) => s.game.unlockedTechIds);
  const selectedTool = useGameStore((s) => s.selectedTool);
  const selectTool = useGameStore((s) => s.selectTool);
  const [hovered, setHovered] = useState<BuildingType | null>(null);

  const hoveredDef = hovered ? BUILDINGS[hovered] : null;
  const hoveredLocked = hoveredDef?.requiredTechId
    ? !unlockedTechIds.includes(hoveredDef.requiredTechId)
    : false;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
      {/* Hover Popover */}
      {hoveredDef && (
        <div className="glass-panel-strong mb-2 max-w-md animate-fade-in rounded-xl px-4 py-2.5 text-left">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-md"
                style={{
                  backgroundColor: `${hoveredDef.accentColor}22`,
                  color: hoveredDef.accentColor,
                }}
              >
                <BuildingIcon type={hoveredDef.type} className="h-3.5 w-3.5" />
              </span>
              <span className="font-display text-sm font-bold text-slate-100">
                {hoveredDef.name}
              </span>
            </div>
            <span className="font-mono-num text-xs font-bold text-amber-300">
              ${hoveredDef.cost} · ${hoveredDef.upkeepPerHour}/h
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-300">
            {hoveredDef.description}
          </p>
          <div className="mt-1.5 flex items-center justify-between text-[10px]">
            <span className="font-medium text-cyan-300">{hoveredDef.synergyTip}</span>
            {hoveredLocked && hoveredDef.requiredTechId && (
              <span className="font-semibold text-violet-300">
                Requiere: {TECH_MAP[hoveredDef.requiredTechId]?.name}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Dock Bar */}
      <div className="pointer-events-auto glass-panel flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5 custom-scroll">
        {BUILDING_ORDER.map((type) => {
          const def = BUILDINGS[type];
          const isSelected = selectedTool === type;
          const isLocked = Boolean(def.requiredTechId && !unlockedTechIds.includes(def.requiredTechId));
          const canAfford = cash >= def.cost;

          const statText =
            def.baseOutputMW > 0
              ? `${def.baseOutputMW} MW`
              : def.baseStorageMWh > 0
              ? `${def.baseStorageMWh} MWh`
              : def.baseRPPerHour > 0
              ? `+${def.baseRPPerHour} I+D`
              : '+20% Red';

          return (
            <button
              key={type}
              type="button"
              onClick={() => !isLocked && selectTool(type)}
              onMouseEnter={() => setHovered(type)}
              onMouseLeave={() => setHovered(null)}
              aria-disabled={isLocked}
              className={`group relative flex min-w-[78px] flex-col items-center rounded-xl px-2.5 py-2 transition ${
                isSelected
                  ? 'bg-cyan-500/20 ring-2 ring-cyan-400 shadow-lg shadow-cyan-500/20'
                  : isLocked
                  ? 'cursor-help opacity-50 hover:bg-violet-500/10 hover:opacity-80'
                  : 'hover:bg-slate-800/70'
              }`}
            >
              <span className="absolute left-1.5 top-1 font-mono-num text-[9px] text-slate-500">
                {def.hotkey}
              </span>

              {isLocked && (
                <Lock className="absolute right-1.5 top-1.5 h-3 w-3 text-violet-400" />
              )}

              <div
                className="flex h-8 w-8 items-center justify-center rounded-lg transition group-hover:scale-105"
                style={{
                  backgroundColor: `${def.accentColor}20`,
                  color: def.accentColor,
                }}
              >
                <BuildingIcon type={type} className="h-4 w-4" />
              </div>

              <div className="mt-1 text-[11px] font-semibold text-slate-100">
                {def.shortName}
              </div>
              <div className="font-mono-num flex items-center gap-1 text-[10px]">
                <span className={canAfford || isLocked ? 'text-slate-300' : 'text-rose-400 font-bold'}>
                  ${def.cost}
                </span>
              </div>
              <div className="font-mono-num text-[9px] font-medium text-cyan-400/90">
                {statText}
              </div>
            </button>
          );
        })}

        <div className="mx-1 h-12 w-px bg-slate-700/60" />

        {/* Demolish tool */}
        <button
          type="button"
          onClick={() => selectTool('demolish')}
          title="Demoler edificio (D) — Recupera 50%"
          className={`relative flex min-w-[68px] flex-col items-center justify-center rounded-xl px-2.5 py-2 transition ${
            selectedTool === 'demolish'
              ? 'bg-rose-500/25 ring-2 ring-rose-400 text-rose-300'
              : 'text-slate-400 hover:bg-rose-500/10 hover:text-rose-300'
          }`}
        >
          <span className="absolute left-1.5 top-1 font-mono-num text-[9px] text-slate-500">
            D
          </span>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400">
            <Trash2 className="h-4 w-4" />
          </div>
          <div className="mt-1 text-[11px] font-semibold">Demoler</div>
          <div className="text-[9px] text-slate-400">+50% reint.</div>
        </button>
      </div>
    </div>
  );
};
