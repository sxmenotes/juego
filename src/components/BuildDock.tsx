import React, { useState } from 'react';
import { Lock, Trash2, X } from 'lucide-react';
import {
  BUILDING_ORDER,
  BUILDINGS,
  getBuildCostForLevel,
  getLevelOutputMult,
  getLevelUpkeep,
  getResearchedBuildingLevel,
  getSubstationBonusForLevel,
} from '../data/buildings';
import { TECH_MAP } from '../data/techTree';
import { useGameStore } from '../store/useGameStore';
import { BuildingType } from '../types/game';
import { BuildingIcon } from './Icons';

export const BuildDock: React.FC = () => {
  const cash = useGameStore((s) => s.game.cash);
  const unlockedTechIds = useGameStore((s) => s.game.unlockedTechIds);
  const selectedTool = useGameStore((s) => s.selectedTool);
  const selectTool = useGameStore((s) => s.selectTool);
  const focusTechInDrawer = useGameStore((s) => s.focusTechInDrawer);
  const [hovered, setHovered] = useState<BuildingType | null>(null);

  const hoveredDef = hovered ? BUILDINGS[hovered] : null;
  const hoveredLvl = hovered ? getResearchedBuildingLevel(hovered, unlockedTechIds) : 1;
  const hoveredCost = hovered ? getBuildCostForLevel(hovered, hoveredLvl) : 0;
  const hoveredUpkeep = hovered ? getLevelUpkeep(hovered, hoveredLvl) : 0;
  const hoveredLocked = hoveredDef?.requiredTechId
    ? !unlockedTechIds.includes(hoveredDef.requiredTechId)
    : false;

  const selectedDef =
    selectedTool && selectedTool !== 'demolish' ? BUILDINGS[selectedTool] : null;
  const selectedLvl =
    selectedTool && selectedTool !== 'demolish'
      ? getResearchedBuildingLevel(selectedTool, unlockedTechIds)
      : 1;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-2 z-20 flex flex-col items-center px-2 pb-[env(safe-area-inset-bottom)] sm:bottom-3 sm:px-3">
      {/* Desktop Hover Popover */}
      {hoveredDef && (
        <div className="glass-panel-strong mb-2 hidden max-w-md animate-fade-in rounded-xl px-4 py-2.5 text-left sm:block">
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
                {hoveredDef.name}{' '}
                {!hoveredLocked && (
                  <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    Nv. {hoveredLvl}
                  </span>
                )}
              </span>
            </div>
            <span className="font-mono-num text-xs font-bold text-amber-300">
              ${hoveredCost} · ${hoveredUpkeep}/h
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-300">
            {hoveredDef.description}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
            <span className="font-medium text-cyan-300">{hoveredDef.synergyTip}</span>
            {hoveredLocked && hoveredDef.requiredTechId ? (
              <span className="font-semibold text-violet-300">
                Clic para ver en Árbol I+D: {TECH_MAP[hoveredDef.requiredTechId]?.name}
              </span>
            ) : (
              <span className="text-slate-400">Construir encima reemplaza</span>
            )}
          </div>
        </div>
      )}

      {/* Mobile Selected Tool Compact Pill */}
      {selectedTool && (
        <div className="pointer-events-auto glass-panel-strong mb-1.5 flex max-w-[calc(100vw-16px)] items-center gap-2 rounded-full px-3 py-1 text-[11px] sm:hidden">
          <span className="truncate font-semibold text-cyan-200">
            {selectedTool === 'demolish'
              ? 'Toca una planta para demoler (+45%)'
              : selectedDef
              ? `${selectedDef.shortName} Nv.${selectedLvl}: ${selectedDef.synergyTip}`
              : ''}
          </span>
          <button
            type="button"
            onClick={() => selectTool(null)}
            className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-white"
            aria-label="Cancelar herramienta"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dock Bar */}
      <div className="pointer-events-auto glass-panel flex max-w-full touch-pan-x items-center gap-1 overflow-x-auto rounded-2xl p-1 no-scrollbar sm:gap-1.5 sm:p-1.5">
        {BUILDING_ORDER.map((type) => {
          const def = BUILDINGS[type];
          const isSelected = selectedTool === type;
          const isLocked = Boolean(def.requiredTechId && !unlockedTechIds.includes(def.requiredTechId));
          const lvl = getResearchedBuildingLevel(type, unlockedTechIds);
          const cost = getBuildCostForLevel(type, lvl);
          const mult = getLevelOutputMult(lvl);
          const canAfford = cash >= cost;

          const statText =
            def.baseOutputMW > 0
              ? `${Math.round(def.baseOutputMW * mult)} MW`
              : def.baseStorageMWh > 0
              ? `${Math.round(def.baseStorageMWh * mult)} MWh`
              : def.baseRPPerHour > 0
              ? `+${(def.baseRPPerHour * mult).toFixed(1)} I+D`
              : `+${Math.round(getSubstationBonusForLevel(lvl) * 100)}% Red`;

          return (
            <button
              key={type}
              type="button"
              data-testid={`tool-${type}`}
              onClick={() => {
                if (isLocked) {
                  if (def.requiredTechId) focusTechInDrawer(def.requiredTechId);
                  return;
                }
                selectTool(type);
              }}
              onMouseEnter={() => setHovered(type)}
              onMouseLeave={() => setHovered(null)}
              aria-disabled={isLocked}
              className={`group relative flex min-w-[60px] shrink-0 flex-col items-center rounded-xl px-1.5 py-1.5 transition sm:min-w-[76px] sm:px-2.5 sm:py-2 ${
                isSelected
                  ? 'bg-cyan-500/20 ring-2 ring-cyan-400 shadow-lg shadow-cyan-500/20'
                  : isLocked
                  ? 'cursor-help opacity-50 hover:bg-violet-500/10 hover:opacity-80'
                  : 'hover:bg-slate-800/70'
              }`}
            >
              <span className="absolute left-1.5 top-1 hidden font-mono-num text-[9px] text-slate-500 sm:inline">
                {def.hotkey}
              </span>

              {isLocked ? (
                <Lock className="absolute right-1 top-1 h-2.5 w-2.5 text-violet-400 sm:right-1.5 sm:top-1.5 sm:h-3 sm:w-3" />
              ) : lvl > 1 ? (
                <span className="absolute right-1 top-1 rounded bg-emerald-500/25 px-1 font-mono-num text-[8px] font-bold text-emerald-300">
                  N{lvl}
                </span>
              ) : null}

              <div
                className="flex h-7 w-7 items-center justify-center rounded-lg transition group-hover:scale-105 sm:h-8 sm:w-8"
                style={{
                  backgroundColor: `${def.accentColor}20`,
                  color: def.accentColor,
                }}
              >
                <BuildingIcon type={type} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </div>

              <div className="mt-0.5 text-[10px] font-semibold text-slate-100 sm:mt-1 sm:text-[11px]">
                {def.shortName}
              </div>
              <div className="font-mono-num flex items-center gap-1 text-[9px] sm:text-[10px]">
                <span className={canAfford || isLocked ? 'text-slate-300' : 'font-bold text-rose-400'}>
                  ${cost}
                </span>
              </div>
              <div className="hidden font-mono-num text-[9px] font-medium text-cyan-400/90 sm:block">
                {statText}
              </div>
            </button>
          );
        })}

        <div className="mx-0.5 h-10 w-px shrink-0 bg-slate-700/60 sm:mx-1 sm:h-12" />

        {/* Demolish tool */}
        <button
          type="button"
          data-testid="tool-demolish"
          onClick={() => selectTool('demolish')}
          title="Demoler edificio (D) — Recupera 45%"
          className={`relative flex min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl px-1.5 py-1.5 transition sm:min-w-[66px] sm:px-2.5 sm:py-2 ${
            selectedTool === 'demolish'
              ? 'bg-rose-500/25 ring-2 ring-rose-400 text-rose-300'
              : 'text-slate-400 hover:bg-rose-500/10 hover:text-rose-300'
          }`}
        >
          <span className="absolute left-1.5 top-1 hidden font-mono-num text-[9px] text-slate-500 sm:inline">
            D
          </span>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400 sm:h-8 sm:w-8">
            <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </div>
          <div className="mt-0.5 text-[10px] font-semibold sm:mt-1 sm:text-[11px]">Demoler</div>
          <div className="hidden text-[9px] text-slate-400 sm:block">+45% reint.</div>
        </button>
      </div>
    </div>
  );
};
