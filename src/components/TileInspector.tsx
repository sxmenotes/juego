import React from 'react';
import { ArrowUpCircle, Sparkles, Trash2, X } from 'lucide-react';
import {
  BUILDINGS,
  TERRAIN_LABELS,
  WEATHERS,
  getDemolishRefund,
  getLevelOutputMult,
  getLevelUpkeep,
  getUpgradeCost,
} from '../data/buildings';
import { getSolarCurve, getWindGustFactor } from '../engine/simulation';
import { getTileSynergies } from '../engine/synergies';
import { useGameStore } from '../store/useGameStore';
import { BuildingIcon } from './Icons';

export const TileInspector: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const selectedTile = useGameStore((s) => s.selectedTile);
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const selectTile = useGameStore((s) => s.selectTile);
  const upgradeTile = useGameStore((s) => s.upgradeTile);
  const demolishTile = useGameStore((s) => s.demolishTile);

  if (!selectedTile || activeDrawer) return null;

  const tile = game.grid[selectedTile.y]?.[selectedTile.x];
  if (!tile) return null;

  const b = tile.building;
  const def = b ? BUILDINGS[b.type] : null;
  const syn = b
    ? getTileSynergies(game.grid, tile.x, tile.y, b.type, game.unlockedTechIds)
    : null;

  const nextLevel = b && b.level < 3 ? ((b.level + 1) as 2 | 3) : null;
  const upgradeCost = b && nextLevel ? getUpgradeCost(b.type, nextLevel) : 0;
  const refund = b ? getDemolishRefund(b.type, b.level) : 0;

  let liveMetricLabel = '';
  let liveMetricValue = '';
  if (b && def && syn) {
    const levelMult = getLevelOutputMult(b.level);
    const weatherMeta = WEATHERS[game.weather];
    if (b.type === 'solar') {
      liveMetricLabel = 'Salida actual';
      liveMetricValue = `${(
        def.baseOutputMW *
        levelMult *
        syn.totalMultiplier *
        getSolarCurve(game.hourOfDay) *
        weatherMeta.solarMult
      ).toFixed(1)} MW`;
    } else if (b.type === 'wind') {
      liveMetricLabel = 'Salida actual';
      liveMetricValue = `${(
        def.baseOutputMW *
        levelMult *
        syn.totalMultiplier *
        getWindGustFactor(game.totalHours) *
        weatherMeta.windMult
      ).toFixed(1)} MW`;
    } else if (def.baseOutputMW > 0) {
      liveMetricLabel = 'Salida actual';
      liveMetricValue = `${(def.baseOutputMW * levelMult * syn.totalMultiplier).toFixed(1)} MW`;
    } else if (def.baseStorageMWh > 0) {
      liveMetricLabel = 'Capacidad';
      liveMetricValue = `${Math.round(def.baseStorageMWh * levelMult * syn.totalMultiplier)} MWh`;
    } else if (def.baseRPPerHour > 0) {
      liveMetricLabel = 'Investigación';
      liveMetricValue = `${(def.baseRPPerHour * levelMult * syn.totalMultiplier).toFixed(1)} I+D/h`;
    } else {
      liveMetricLabel = 'Efecto de red';
      liveMetricValue = '+20% vecinos';
    }
  }

  return (
    <div className="pointer-events-auto fixed right-3 top-20 z-20 w-72 animate-slide-in-right">
      <div className="glass-panel-strong rounded-2xl p-4">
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
                {b && <span className="ml-1.5 font-semibold text-emerald-400">Nv. {b.level}</span>}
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
              'Río: ideal para Hidroeléctrica o para refrigerar plantas adyacentes.'}
            {tile.terrain === 'city' &&
              'Centro Urbano: consume energía eléctrica. Los Centros I+D adyacentes ganan +25%.'}
            {tile.terrain === 'plains' &&
              'Llanura despejada: apta para Solar, Eólica, Baterías, Subestaciones e I+D.'}
            {tile.terrain === 'industrial' && 'Zona Industrial del municipio.'}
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

            <div className="mt-4 flex flex-col gap-2">
              {nextLevel ? (
                <button
                  type="button"
                  onClick={() => upgradeTile(tile.x, tile.y)}
                  disabled={game.cash < upgradeCost}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowUpCircle className="h-4 w-4" />
                  Mejorar a Nv. {nextLevel} (${upgradeCost})
                </button>
              ) : (
                <div className="rounded-xl bg-amber-500/10 py-1.5 text-center text-[11px] font-bold text-amber-300 ring-1 ring-amber-400/30">
                  Nivel Máximo Alcanzado
                </div>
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
