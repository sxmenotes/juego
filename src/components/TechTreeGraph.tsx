import React, { useMemo, useState } from 'react';
import { CheckCircle2, GitBranch, Info, Lock, Sparkles } from 'lucide-react';
import {
  BUILDING_ORDER,
  BUILDINGS,
  getLevelOutputMult,
  getResearchedBuildingLevel,
  getSubstationBonusForLevel,
} from '../data/buildings';
import { TECH_BRANCH_META, TECH_MAP, TECH_TREE } from '../data/techTree';
import { canStartResearch } from '../engine/simulation';
import { useGameStore } from '../store/useGameStore';
import { BuildingType, TechBranch, TechNode } from '../types/game';
import { BuildingIcon } from './Icons';

const BRANCH_ORDER: TechBranch[] = ['generation', 'storage', 'grid', 'resilience'];

// Exact SVG coordinate layout for the 4-branch × 4-tier Engineering Research Tree
const TREE_LEFT_HEADER_W = 136;
const CARD_W = 166;
const CARD_H = 148;
const COL_GAP = 34;
const ROW_GAP = 16;
const TREE_PAD_X = 8;
const TREE_PAD_Y = 28;

const CANVAS_W =
  TREE_PAD_X * 2 + TREE_LEFT_HEADER_W + 14 + 4 * CARD_W + 3 * COL_GAP;
const CANVAS_H = TREE_PAD_Y + 4 * CARD_H + 3 * ROW_GAP + 8;

function getNodePosition(branch: TechBranch, tier: 1 | 2 | 3 | 4): { x: number; y: number } {
  const row = BRANCH_ORDER.indexOf(branch);
  const col = tier - 1;
  const x = TREE_PAD_X + TREE_LEFT_HEADER_W + 14 + col * (CARD_W + COL_GAP);
  const y = TREE_PAD_Y + row * (CARD_H + ROW_GAP);
  return { x, y };
}

function collectLineage(focusId: string | null): Set<string> {
  const out = new Set<string>();
  if (!focusId || !TECH_MAP[focusId]) return out;

  // Walk ancestors
  const upStack = [focusId];
  while (upStack.length > 0) {
    const cur = upStack.pop()!;
    if (out.has(cur)) continue;
    out.add(cur);
    const node = TECH_MAP[cur];
    for (const req of node?.requires ?? []) {
      upStack.push(req);
    }
  }

  // Walk direct children & descendants in main tree
  let added = true;
  const downSet = new Set<string>([focusId]);
  while (added) {
    added = false;
    for (const t of TECH_TREE) {
      if (!downSet.has(t.id) && t.requires?.some((r) => downSet.has(r))) {
        downSet.add(t.id);
        out.add(t.id);
        added = true;
      }
    }
  }

  return out;
}

function getStatForBuildingLevel(type: BuildingType, level: 1 | 2 | 3): string {
  const def = BUILDINGS[type];
  const m = getLevelOutputMult(level);
  if (def.baseOutputMW > 0) return `${Math.round(def.baseOutputMW * m)} MW`;
  if (def.baseStorageMWh > 0) return `${Math.round(def.baseStorageMWh * m)} MWh`;
  if (def.baseRPPerHour > 0) return `+${(def.baseRPPerHour * m).toFixed(1)} I+D/h`;
  return `+${Math.round(getSubstationBonusForLevel(level) * 100)}% vecinos`;
}

function getLevelTechId(type: BuildingType, level: 1 | 2 | 3): string | null {
  if (level === 1) {
    if (type === 'geothermal') return 'geo_lv1';
    if (type === 'fusion') return 'fusion_lv1';
    return null;
  }
  const prefix = type === 'geothermal' ? 'geo' : type;
  return `${prefix}_lv${level}`;
}

export const TechTreeGraph: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const researchTech = useGameStore((s) => s.researchTech);
  const focusedTechId = useGameStore((s) => s.focusedTechId);
  const focusTechInDrawer = useGameStore((s) => s.focusTechInDrawer);

  const [section, setSection] = useState<'all' | 'tree' | 'plants'>('all');
  const [hoveredTechId, setHoveredTechId] = useState<string | null>(null);

  const activeHighlightId = hoveredTechId ?? focusedTechId;
  const highlightedIds = useMemo(() => collectLineage(activeHighlightId), [activeHighlightId]);

  const treeNodes = useMemo(
    () => TECH_TREE.filter((t) => t.category === 'grid_systems' && t.branch),
    []
  );

  const activeNode = game.activeResearchId ? TECH_MAP[game.activeResearchId] : null;
  const activeProg = activeNode ? game.researchProgress[activeNode.id] ?? 0 : 0;
  const hourlyRP = game.lastTickStats.rpPerHour + 0.5;

  const renderNodeActionButton = (node: TechNode, compact = false) => {
    const unlocked = game.unlockedTechIds.includes(node.id);
    const isActive = game.activeResearchId === node.id;
    const alreadyPaid = game.researchPaid.includes(node.id);
    const prog = game.researchProgress[node.id] ?? 0;
    const progPct = Math.min(100, Math.round((prog / node.costRP) * 100));
    const check = canStartResearch(game, node.id);
    const estHours = Math.max(1, Math.ceil((node.costRP - prog) / Math.max(0.5, hourlyRP)));

    if (unlocked) {
      return (
        <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" /> Investigado
        </span>
      );
    }

    if (isActive) {
      return (
        <span className="font-mono-num text-[10px] font-bold text-violet-300 animate-pulse-soft">
          En curso {progPct}% (~{estHours}h)
        </span>
      );
    }

    return (
      <button
        type="button"
        data-testid={`tech-start-${node.id}`}
        disabled={!check.ok}
        onClick={() => researchTech(node.id)}
        className={`rounded-lg bg-violet-500 font-bold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400 ${
          compact ? 'px-2 py-1 text-[9px]' : 'w-full px-2.5 py-1 text-[10px]'
        }`}
      >
        {alreadyPaid
          ? `Reanudar (${progPct}%)`
          : check.ok
          ? `Investigar $${node.costCash}`
          : check.needsCash
          ? `Faltan fondos ($${node.costCash})`
          : `Bloqueado ($${node.costCash})`}
      </button>
    );
  };

  const renderPrerequisiteChips = (node: TechNode, onChipClick?: (reqId: string) => void) => {
    if (!node.requires || node.requires.length === 0) return null;
    if (game.unlockedTechIds.includes(node.id)) return null;

    return (
      <div className="mt-1 flex flex-wrap gap-1">
        {node.requires.map((reqId) => {
          const reqMet = game.unlockedTechIds.includes(reqId);
          const reqName = TECH_MAP[reqId]?.name ?? reqId;
          return (
            <button
              key={reqId}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChipClick?.(reqId);
              }}
              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold transition ${
                reqMet
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/35 hover:bg-amber-500/25'
              }`}
              title={reqMet ? `Requisito cumplido: ${reqName}` : `Clic para localizar requisito: ${reqName}`}
            >
              {reqMet ? '✓' : '🔒'} {reqName}
            </button>
          );
        })}
      </div>
    );
  };

  const focusedNode = focusedTechId ? TECH_MAP[focusedTechId] : null;

  return (
    <div data-testid="tech-tree-graph" className="space-y-3.5">
      {/* Active Research Progress Banner */}
      <div className="rounded-xl bg-violet-500/12 p-3 ring-1 ring-violet-400/30">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-violet-200">
            {activeNode ? `Investigando: ${activeNode.name}` : 'Ninguna investigación activa'}
          </span>
          <span className="font-mono-num text-[11px] text-violet-300">
            Velocidad: +{hourlyRP.toFixed(1)} I+D/h · Reserva: {Math.floor(game.researchPoints)} I+D
          </span>
        </div>
        {activeNode ? (
          <>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all"
                style={{ width: `${Math.min(100, (activeProg / activeNode.costRP) * 100)}%` }}
              />
            </div>
            <div className="font-mono-num mt-1 flex justify-between text-[10px] text-slate-300">
              <span>
                {activeProg.toFixed(1)} / {activeNode.costRP} puntos I+D
              </span>
              <span>{activeNode.effectLabel}</span>
            </div>
          </>
        ) : (
          <p className="mt-1 text-[11px] text-slate-400">
            Selecciona cualquier nodo del árbol abajo. Ninguna tecnología bloquea a otras. Construye{' '}
            <span className="font-semibold text-violet-300">Centros de I+D</span> para acelerar el progreso.
          </p>
        )}
      </div>

      {/* Highlighted Path Helper Banner when clicking a locked Dock building (Geothermal / Fusion) */}
      {focusedNode && !game.unlockedTechIds.includes(focusedNode.id) && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2.5 text-[11px] text-cyan-100">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
            <div>
              <div className="font-bold text-cyan-200">
                Ruta resaltada hacia {focusedNode.name}:
              </div>
              <div className="mt-0.5 text-slate-200">
                {focusedNode.requires && focusedNode.requires.length > 0 ? (
                  <>
                    Requiere investigar:{' '}
                    {focusedNode.requires
                      .map((r) => {
                        const ok = game.unlockedTechIds.includes(r);
                        return `${ok ? '✓' : '🔒'} ${TECH_MAP[r]?.name ?? r}`;
                      })
                      .join(' + ')}
                  </>
                ) : (
                  'Sin requisitos previos — disponible apenas tengas el efectivo.'
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Todo el I+D (33)'],
              ['tree', 'Árbol Tecnológico (16)'],
              ['plants', 'Niveles de Plantas Nv. 1–3 (17)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                section === id
                  ? 'bg-violet-500/25 text-violet-200 ring-1 ring-violet-400/50'
                  : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-slate-400">
          Desbloqueadas: <strong className="text-emerald-300">{game.unlockedTechIds.length}</strong> / {TECH_TREE.length}
        </span>
      </div>

      {/* ===================================================================== */}
      {/* PART 1: TRUE VISUAL SVG RESEARCH TREE (4 Branches × 4 Tiers)          */}
      {/* ===================================================================== */}
      {(section === 'all' || section === 'tree') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              <GitBranch className="h-3.5 w-3.5" />
              <span>Árbol de Ingeniería, Automatización y Desbloqueo de Fusión</span>
            </div>
            <span className="text-[10px] text-slate-400 sm:hidden">Desliza horizontalmente ➔</span>
          </div>

          <div className="custom-scroll overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/80 p-2">
            <div
              className="relative select-none"
              style={{ width: `${CANVAS_W}px`, height: `${CANVAS_H}px` }}
            >
              {/* Tier Column Headers */}
              {(['Tier I · Base', 'Tier II · Avanzado', 'Tier III · Alta Ing.', 'Tier IV · Cúspide'] as const).map(
                (label, colIdx) => {
                  const left =
                    TREE_PAD_X + TREE_LEFT_HEADER_W + 14 + colIdx * (CARD_W + COL_GAP);
                  return (
                    <div
                      key={label}
                      style={{ left: `${left}px`, top: '4px', width: `${CARD_W}px` }}
                      className="absolute text-center text-[10px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      {label}
                    </div>
                  );
                }
              )}

              {/* Branch Row Headers on the Left */}
              {BRANCH_ORDER.map((branch, rowIdx) => {
                const meta = TECH_BRANCH_META[branch];
                const top = TREE_PAD_Y + rowIdx * (CARD_H + ROW_GAP);
                return (
                  <div
                    key={branch}
                    style={{
                      left: `${TREE_PAD_X}px`,
                      top: `${top}px`,
                      width: `${TREE_LEFT_HEADER_W}px`,
                      height: `${CARD_H}px`,
                      borderColor: `${meta.color}40`,
                    }}
                    className="absolute flex flex-col justify-center rounded-xl border bg-slate-900/75 p-2.5"
                  >
                    <div
                      className="text-[11px] font-bold leading-tight"
                      style={{ color: meta.color }}
                    >
                      {meta.label}
                    </div>
                    <div className="mt-1 text-[10px] leading-snug text-slate-400">
                      {meta.subtitle}
                    </div>
                  </div>
                );
              })}

              {/* SVG Dependency Connectors Layer */}
              <svg
                width={CANVAS_W}
                height={CANVAS_H}
                className="pointer-events-none absolute inset-0"
              >
                {treeNodes.map((node) => {
                  if (!node.branch || !node.requires) return null;
                  const toPos = getNodePosition(node.branch, node.tier);
                  const x2 = toPos.x;
                  const y2 = toPos.y + CARD_H / 2;
                  const childUnlocked = game.unlockedTechIds.includes(node.id);
                  const childActive = game.activeResearchId === node.id;

                  return node.requires.map((reqId) => {
                    const parent = TECH_MAP[reqId];
                    if (!parent || !parent.branch) return null;
                    const fromPos = getNodePosition(parent.branch, parent.tier);
                    const x1 = fromPos.x + CARD_W;
                    const y1 = fromPos.y + CARD_H / 2;

                    const parentUnlocked = game.unlockedTechIds.includes(reqId);
                    const inHighlight =
                      highlightedIds.has(node.id) && highlightedIds.has(reqId);

                    let stroke = 'rgba(71, 85, 105, 0.55)';
                    let strokeWidth = 2;
                    let dashArray: string | undefined;

                    if (childUnlocked && parentUnlocked) {
                      stroke = '#10b981';
                      strokeWidth = 2.8;
                    } else if (childActive) {
                      stroke = '#a78bfa';
                      strokeWidth = 2.8;
                      dashArray = '5 4';
                    } else if (inHighlight) {
                      stroke = '#22d3ee';
                      strokeWidth = 3;
                    } else if (parentUnlocked) {
                      stroke = 'rgba(34, 211, 238, 0.72)';
                      strokeWidth = 2.3;
                    }

                    const dx = Math.max(20, (x2 - x1) * 0.55);
                    const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                    return (
                      <g key={`${reqId}->${node.id}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={strokeWidth}
                          strokeDasharray={dashArray}
                          strokeLinecap="round"
                        />
                        <circle cx={x1} cy={y1} r={3.2} fill={stroke} />
                        <circle cx={x2} cy={y2} r={3.6} fill={stroke} />
                      </g>
                    );
                  });
                })}
              </svg>

              {/* Tree Node Cards */}
              {treeNodes.map((node) => {
                if (!node.branch) return null;
                const pos = getNodePosition(node.branch, node.tier);
                const unlocked = game.unlockedTechIds.includes(node.id);
                const isActive = game.activeResearchId === node.id;
                const check = canStartResearch(game, node.id);
                const prog = game.researchProgress[node.id] ?? 0;
                const progPct = Math.min(100, Math.round((prog / node.costRP) * 100));
                const isHighlighted = highlightedIds.has(node.id);
                const isFocusedTarget = activeHighlightId === node.id;

                return (
                  <div
                    key={node.id}
                    data-testid={`tech-node-${node.id}`}
                    onMouseEnter={() => setHoveredTechId(node.id)}
                    onMouseLeave={() => setHoveredTechId(null)}
                    style={{
                      left: `${pos.x}px`,
                      top: `${pos.y}px`,
                      width: `${CARD_W}px`,
                      height: `${CARD_H}px`,
                    }}
                    className={`absolute flex flex-col justify-between rounded-xl border p-2.5 transition ${
                      unlocked
                        ? 'border-emerald-500/55 bg-emerald-950/45 shadow-md shadow-emerald-950/40'
                        : isActive
                        ? 'border-violet-400 bg-violet-950/60 ring-2 ring-violet-400/50'
                        : isFocusedTarget
                        ? 'border-cyan-400 bg-slate-900/95 ring-2 ring-cyan-400/60'
                        : isHighlighted
                        ? 'border-cyan-400/60 bg-slate-900/90'
                        : check.ok
                        ? 'border-slate-600/90 bg-slate-900/85 hover:border-violet-400/60'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[11px] font-bold leading-tight text-slate-100">
                          {node.name}
                        </span>
                        {unlocked ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : !check.ok && !isActive ? (
                          <Lock className="h-3 w-3 shrink-0 text-slate-500" />
                        ) : null}
                      </div>

                      <div className="mt-1 inline-block rounded bg-violet-500/18 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                        {node.effectLabel}
                      </div>

                      <p
                        className="mt-1 line-clamp-2 text-[9.5px] leading-tight text-slate-300/90"
                        title={node.description}
                      >
                        {node.description}
                      </p>

                      {renderPrerequisiteChips(node, (reqId) => focusTechInDrawer(reqId))}
                    </div>

                    <div>
                      {prog > 0 && !unlocked && (
                        <div className="mb-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-violet-400"
                            style={{ width: `${progPct}%` }}
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-1 border-t border-slate-800/80 pt-1">
                        {!unlocked && (
                          <span className="font-mono-num shrink-0 text-[9px] text-slate-400">
                            {node.costRP} I+D
                          </span>
                        )}
                        <div className="flex-1 text-right">{renderNodeActionButton(node, true)}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PART 2: CONNECTED 3-LEVEL PLANT EVOLUTION TREE (Nv. 1 ➔ Nv. 2 ➔ Nv. 3) */}
      {/* ===================================================================== */}
      {(section === 'all' || section === 'plants') && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-start gap-2 rounded-xl bg-slate-900/80 p-2.5 text-[11px] leading-snug text-slate-300 ring-1 ring-slate-700/70">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <strong className="text-emerald-300">Evolución de Plantas (Nv. 1 ➔ Nv. 2 ➔ Nv. 3):</strong>{' '}
              cuando investigas un nivel superior, todas las <strong>nuevas plantas</strong> de ese tipo nacen directamente en ese nivel, mientras las ya construidas conservan su nivel original (construye encima para reemplazarlas).
            </div>
          </div>

          {BUILDING_ORDER.map((bType) => {
            const def = BUILDINGS[bType];
            const currentLvl = getResearchedBuildingLevel(bType, game.unlockedTechIds);
            const baseLocked = Boolean(
              def.requiredTechId && !game.unlockedTechIds.includes(def.requiredTechId)
            );

            return (
              <div
                key={bType}
                className="rounded-xl border border-slate-800 bg-slate-900/65 p-3"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-md"
                      style={{ backgroundColor: `${def.accentColor}22`, color: def.accentColor }}
                    >
                      <BuildingIcon type={bType} className="h-3.5 w-3.5" />
                    </span>
                    <span className="font-display text-xs font-bold text-slate-100">
                      {def.name}
                    </span>
                  </div>

                  {baseLocked && def.requiredTechId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSection('all');
                        focusTechInDrawer(def.requiredTechId!);
                      }}
                      className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-400/35 transition hover:bg-amber-500/25"
                    >
                      🔒 Ver ruta de desbloqueo en el Árbol ↑
                    </button>
                  ) : (
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                      Nuevas construcciones: Nv. {currentLvl}
                    </span>
                  )}
                </div>

                {/* 3-Step Connected Chain with SVG Connector Arrows */}
                <div className="grid grid-cols-[1fr_24px_1fr_24px_1fr] items-stretch gap-1">
                  {([1, 2, 3] as const).map((lvl) => {
                    const techId = getLevelTechId(bType, lvl);
                    const node = techId ? TECH_MAP[techId] : null;
                    const unlocked = node ? game.unlockedTechIds.includes(node.id) : true;
                    const isActive = node ? game.activeResearchId === node.id : false;
                    const check = node
                      ? canStartResearch(game, node.id)
                      : { ok: true, needsCash: false };

                    const nextTechId = lvl < 3 ? getLevelTechId(bType, (lvl + 1) as 2 | 3) : null;
                    const nextUnlocked = nextTechId
                      ? game.unlockedTechIds.includes(nextTechId)
                      : false;

                    // Avoid duplicate data-testid when `geo_lv1` / `fusion_lv1` is already rendered in the top SVG tree
                    const testId =
                      node && (section === 'plants' || (node.id !== 'geo_lv1' && node.id !== 'fusion_lv1'))
                        ? `tech-node-${node.id}`
                        : `tech-plant-${bType}-lv${lvl}`;

                    return (
                      <React.Fragment key={lvl}>
                        <div
                          data-testid={testId}
                          className={`flex h-full flex-col justify-between rounded-lg border p-2 transition ${
                            unlocked
                              ? 'border-emerald-500/45 bg-emerald-950/35'
                              : isActive
                              ? 'border-violet-400 bg-violet-950/50 ring-1 ring-violet-400/50'
                              : check.ok
                              ? 'border-slate-700 bg-slate-950/75'
                              : 'border-slate-800/80 bg-slate-950/45'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between text-[10px] font-bold text-slate-100">
                              <span>Nivel {lvl}</span>
                              {unlocked ? (
                                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                              ) : !check.ok && !isActive ? (
                                <Lock className="h-3 w-3 text-slate-500" />
                              ) : null}
                            </div>
                            <div className="font-mono-num mt-0.5 text-[10px] font-semibold text-cyan-300">
                              {getStatForBuildingLevel(bType, lvl)}
                            </div>

                            {node &&
                              renderPrerequisiteChips(node, (reqId) => {
                                setSection('all');
                                focusTechInDrawer(reqId);
                              })}
                          </div>

                          <div className="mt-2 border-t border-slate-800/80 pt-1.5">
                            {!node ? (
                              <span className="text-[9px] font-semibold text-emerald-400">
                                Base inicial
                              </span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                {!unlocked && (
                                  <span className="font-mono-num text-[9px] text-slate-400">
                                    ${node.costCash} · {node.costRP} I+D
                                  </span>
                                )}
                                {renderNodeActionButton(node, true)}
                              </div>
                            )}
                          </div>
                        </div>

                        {lvl < 3 && (
                          <div className="flex items-center justify-center">
                            <svg width="24" height="20" viewBox="0 0 24 20" className="overflow-visible">
                              <line
                                x1="0"
                                y1="10"
                                x2="18"
                                y2="10"
                                stroke={
                                  nextUnlocked
                                    ? '#10b981'
                                    : unlocked
                                    ? '#22d3ee'
                                    : '#475569'
                                }
                                strokeWidth="2.2"
                                strokeLinecap="round"
                              />
                              <polygon
                                points="16,5 23,10 16,15"
                                fill={
                                  nextUnlocked
                                    ? '#10b981'
                                    : unlocked
                                    ? '#22d3ee'
                                    : '#475569'
                                }
                              />
                            </svg>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
