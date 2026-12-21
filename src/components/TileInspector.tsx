import React from 'react';
import { RefreshCw, Sparkles, Trash2, Wrench, X } from 'lucide-react';
import {
  BUILDINGS,
  TERRAIN_LABELS,
  getBuildCostForLevel,
  getDemolishRefund,
  getLevelOutputMult,
  getLevelUpkeep,
  getRepairCost,
  getResearchedBuildingLevel,
  getSubstationBonusForLevel,
} from '../data/buildings';
import {
  getBlendedWeather,
  getConditionEfficiency,
  getSolarCurve,
  getWindGustFactor,
} from '../engine/simulation';
import { getTileSynergies } from '../engine/synergies';
import { useGameStore } from '../store/useGameStore';
import { BuildingIcon } from './Icons';

export const TileInspector: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const selectedTile = useGameStore((s) => s.selectedTile);
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const selectTile = useGameStore((s) => s.selectTile);
  const selectTool = useGameStore((s) => s.selectTool);
  const buildOnTile = useGameStore((s) => s.buildOnTile);
  const repairTile = useGameStore((s) => s.repairTile);
  const demolishTile = useGameStore((s) => s.demolishTile);

  if (!selectedTile || activeDrawer) return null;

  const tile = game.grid[selectedTile.y]?.[selectedTile.x];
  if (!tile) return null;

  const b = tile.building;
  const def = b ? BUILDINGS[b.type] : null;
  const syn = b
    ? getTileSynergies(game.grid, tile.x, tile.y, b.type, game.unlockedTechIds)
    : null;

  const cond = b ? Math.round(b.condition ?? 100) : 100;
  const condEff = getConditionEfficiency(cond);
  const repairCost = b && cond < 99 ? getRepairCost(b.type, b.level, cond) : 0;
  const refund = b ? getDemolishRefund(b.type, b.level) : 0;

  // Check if player has researched a higher blueprint level for this building type!
  const researchedLvl = b ? getResearchedBuildingLevel(b.type, game.unlockedTechIds) : 1;
  const canReplaceWithHigher = Boolean(b && researchedLvl > b.level);
  const replaceNetCost =
    b && canReplaceWithHigher ? getBuildCostForLevel(b.type, researchedLvl) - refund : 0;

  let liveMetricLabel = '';
  let liveMetricValue = '';
  if (b && def && syn) {
    const levelMult = getLevelOutputMult(b.level);
    const blendedW = getBlendedWeather(game);
    if (b.type === 'solar') {
      liveMetricLabel = 'Salida actual';
      liveMetricValue = `${(
        def.baseOutputMW *
        levelMult *
        syn.totalMultiplier *
        condEff *
        getSolarCurve(game.hourOfDay) *
        blendedW.solarMult
      ).toFixed(1)} MW`;
    } else if (b.type === 'wind') {
      liveMetricLabel = 'Salida actual';
      liveMetricValue = `${(
        def.baseOutputMW *
        levelMult *
        syn.totalMultiplier *
        condEff *
        getWindGustFactor(game.totalHours) *
        blendedW.windMult
      ).toFixed(1)} MW`;
    } else if (def.baseOutputMW > 0) {
      liveMetricLabel = 'Salida actual';
      liveMetricValue = `${(def.baseOutputMW * levelMult * syn.totalMultiplier * condEff).toFixed(1)} MW`;
    } else if (def.baseStorageMWh > 0) {
      liveMetricLabel = 'Capacidad';
      liveMetricValue = `${Math.round(def.baseStorageMWh * levelMult * syn.totalMultiplier * condEff)} MWh`;
    } else if (def.baseRPPerHour > 0) {
      liveMetricLabel = 'Investigación';
      liveMetricValue = `${(def.baseRPPerHour * levelMult * syn.totalMultiplier * condEff).toFixed(1)} I+D/h`;
    } else {
      liveMetricLabel = 'Efecto de red';
      liveMetricValue = `+${Math.round(getSubstationBonusForLevel(b.level) * 100)}% vecinos`;
    }
  }

  return (
    <div className="pointer-events-auto fixed inset-x-2 bottom-[96px] z-30 animate-slide-in-up sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-20 sm:w-72 sm:animate-slide-in-right">
      <div className="glass-panel-strong max-h-[58dvh] overflow-y-auto rounded-2xl p-3.5 custom-scroll sm:max-h-none sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {b && def ? (
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${def.accentColor}22`, color: def.accentColor }}
              >
                <BuildingIcon type={b.type} className="h-5 w-5" />
              </div>
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-slate-400">
                <Sparkles className="h-4 w-4" />
              </div>
            )}
            <div>
              <div className="font-display text-sm font-bold text-slate-100">
                {def ? def.name : TERRAIN_LABELS[tile.terrain]}
              </div>
              <div className="text-[11px] text-slate-400">
                {TERRAIN_LABELS[tile.terrain]} · ({tile.x}, {tile.y})
                {b && (
                  <span className="ml-1.5 font-semibold text-emerald-400">
                    Construido Nv. {b.level}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => selectTile(null)}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!b && (
          <div className="mt-3 rounded-xl bg-slate-900/60 p-3 text-xs text-slate-300">
            {tile.terrain === 'highland' &&
              'Colina Alta: excelente ubicación para Aerogeneradores (+35% producción).'}
            {tile.terrain === 'river' &&
              'Río: ideal para Hidroeléctrica, Solar Flotante (I+D) o refrigerar plantas adyacentes.'}
            {tile.terrain === 'city' &&
              'Centro Urbano: consume energía eléctrica. Los Centros I+D adyacentes ganan +25%.'}
            {tile.terrain === 'plains' &&
              'Llanura despejada: apta para Solar, Eólica, Baterías, Gas, Subestaciones e I+D.'}
            {tile.terrain === 'industrial' &&
              'Zona Industrial: las Turbinas de Gas adyacentes ganan +15%.'}
          </div>
        )}

        {b && def && syn && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-900/60 p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  {liveMetricLabel}
                </div>
                <div className="font-mono-num mt-0.5 text-sm font-bold text-cyan-300">
                  {liveMetricValue}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/60 p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Mantenimiento
                </div>
                <div className="font-mono-num mt-0.5 text-sm font-bold text-amber-300">
                  -${getLevelUpkeep(b.type, b.level)}/h
                </div>
              </div>
            </div>

            {/* Condition / Wear Bar */}
            <div className="mt-2.5 rounded-xl bg-slate-900/60 p-2.5">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>Estado estructural</span>
                <span
                  className={`font-mono-num font-bold ${
                    cond >= 85 ? 'text-emerald-400' : cond >= 55 ? 'text-amber-400' : 'text-rose-400'
                  }`}
                >
                  {cond}% {cond < 85 && `(${Math.round(condEff * 100)}% ef.)`}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    cond >= 85 ? 'bg-emerald-400' : cond >= 55 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${cond}%` }}
                />
              </div>
            </div>

            {syn.bonuses.length > 0 && (
              <div className="mt-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Sinergias Activas
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {syn.bonuses.map((bon) => (
                    <span
                      key={bon.source}
                      className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30"
                    >
                      +{Math.round(bon.multiplierBonus * 100)}% {bon.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3 rounded-lg bg-slate-900/50 px-2.5 py-1.5 text-[10px] text-slate-400">
              Las plantas conservan el nivel con el que se construyeron. Puedes construir otra planta encima para reemplazarla.
            </div>

            <div className="mt-3 flex flex-col gap-2">
              {canReplaceWithHigher && (
                <button
                  type="button"
                  disabled={game.cash < replaceNetCost}
                  onClick={() => {
                    selectTool(b.type);
                    buildOnTile(tile.x, tile.y);
                    selectTool(null);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reemplazar por Nv. {researchedLvl} (-${replaceNetCost} neto)
                </button>
              )}

              {cond < 99 && (
                <button
                  type="button"
                  onClick={() => repairTile(tile.x, tile.y)}
                  disabled={game.cash < repairCost}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Reparar al 100% (${repairCost})
                </button>
              )}

              <button
                type="button"
                onClick={() => demolishTile(tile.x, tile.y)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/25 transition hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Demoler (+${refund})
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
