import React, { useState } from 'react';
import {
  Ban,
  BarChart3,
  BatteryCharging,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Leaf,
  Lock,
  PlugZap,
  ShieldCheck,
  TrendingUp,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { getRepairCost } from '../data/buildings';
import { TECH_MAP, TECH_TREE } from '../data/techTree';
import { canStartResearch } from '../engine/simulation';
import { useGameStore } from '../store/useGameStore';
import {
  BatteryMode,
  Contract,
  GRID_SIZE,
  TechBranch,
  TechNode,
  TelemetryPoint,
  TickStats,
} from '../types/game';

function formatMoney(amount: number, showPlus = false): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded).toLocaleString('es-ES');
  if (rounded < 0) return `-$${abs}`;
  return `${showPlus ? '+' : ''}$${abs}`;
}

const PowerChart: React.FC<{ data: TelemetryPoint[] }> = ({ data }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (data.length < 2) {
    return (
      <div className="flex h-32 items-center justify-center rounded-xl bg-slate-900/50 text-xs text-slate-500">
        Recopilando telemetría horaria…
      </div>
    );
  }

  const w = 360;
  const h = 128;
  const padL = 32;
  const padR = 8;
  const padY = 10;
  const maxVal = Math.max(30, ...data.map((d) => Math.max(d.demandMW, d.supplyMW))) * 1.12;
  const maxLabel = Math.round(maxVal);

  const xAt = (i: number) => padL + (i / (data.length - 1)) * (w - padL - padR);
  const yAt = (v: number) => h - padY - (v / maxVal) * (h - padY * 2);

  const supplyLine = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(d.supplyMW)}`).join(' ');
  const supplyArea = `${supplyLine} L ${xAt(data.length - 1)} ${h - padY} L ${xAt(0)} ${h - padY} Z`;
  const demandLine = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(d.demandMW)}`).join(' ');

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * w;
    const clamped = Math.max(padL, Math.min(w - padR, relX));
    const ratio = (clamped - padL) / (w - padL - padR);
    setHoverIdx(Math.round(ratio * (data.length - 1)));
  };

  return (
    <div className="rounded-xl bg-slate-900/60 p-3">
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        <span>Suministro vs Demanda (MW)</span>
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1 text-cyan-300">
            <span className="h-2 w-2 rounded-full bg-cyan-400" /> Sum.
          </span>
          <span className="flex items-center gap-1 text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Dem.
          </span>
        </div>
      </div>

      {hovered && (
        <div className="font-mono-num mb-1 flex items-center justify-between rounded bg-slate-800/80 px-2 py-0.5 text-[10px]">
          <span className="text-slate-400">H{hovered.totalHour}</span>
          <span className="text-cyan-300">Sum: {hovered.supplyMW.toFixed(1)} MW</span>
          <span className="text-amber-300">Dem: {hovered.demandMW.toFixed(1)} MW</span>
          <span className="text-emerald-300">${hovered.spotPrice.toFixed(1)}</span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-28 w-full cursor-crosshair overflow-visible"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="supFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((f) => {
          const y = h - padY - f * (h - padY * 2);
          return (
            <g key={f}>
              <line
                x1={padL}
                x2={w - padR}
                y1={y}
                y2={y}
                stroke="rgba(148,163,184,0.12)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fill="rgba(148,163,184,0.7)"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {Math.round(maxLabel * f)}
              </text>
            </g>
          );
        })}
        <path d={supplyArea} fill="url(#supFill)" />
        <path d={supplyLine} fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" />
        <path d={demandLine} fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="5 3" strokeLinecap="round" />

        {hoverIdx !== null && (
          <g>
            <line
              x1={xAt(hoverIdx)}
              x2={xAt(hoverIdx)}
              y1={padY}
              y2={h - padY}
              stroke="rgba(226,232,240,0.45)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle cx={xAt(hoverIdx)} cy={yAt(data[hoverIdx].supplyMW)} r="3.5" fill="#22d3ee" />
            <circle cx={xAt(hoverIdx)} cy={yAt(data[hoverIdx].demandMW)} r="3.5" fill="#f59e0b" />
          </g>
        )}
      </svg>
    </div>
  );
};

const CashSparkline: React.FC<{ data: TelemetryPoint[]; currentCash: number }> = ({
  data,
  currentCash,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (data.length < 2) return null;

  const w = 360;
  const h = 68;
  const padL = 44;
  const padR = 8;
  const padY = 8;
  const vals = [...data.map((d) => d.cash), Math.round(currentCash)];
  const minVal = Math.min(...vals);
  const maxVal = Math.max(minVal + 100, ...vals);
  const xAt = (i: number) => padL + (i / (vals.length - 1)) * (w - padL - padR);
  const yAt = (v: number) => h - padY - ((v - minVal) / (maxVal - minVal)) * (h - padY * 2);
  const line = vals.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(v)}`).join(' ');
  const trendingDown = currentCash < data[0].cash || currentCash < 50;
  const strokeColor = trendingDown ? '#fb7185' : '#10b981';

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * w;
    const clamped = Math.max(padL, Math.min(w - padR, relX));
    const ratio = (clamped - padL) / (w - padL - padR);
    setHoverIdx(Math.round(ratio * (vals.length - 1)));
  };

  return (
    <div className="rounded-xl bg-slate-900/60 p-3">
      <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        <span>Evolución de Caja</span>
        <span className={`font-mono-num ${trendingDown ? 'text-rose-400' : 'text-emerald-300'}`}>
          {hoverIdx !== null ? formatMoney(vals[hoverIdx]) : formatMoney(Math.floor(currentCash))}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-[68px] w-full cursor-crosshair"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <text x={padL - 5} y={padY + 4} textAnchor="end" fill="rgba(148,163,184,0.7)" fontSize="9" fontFamily="JetBrains Mono, monospace">
          {formatMoney(maxVal)}
        </text>
        <text x={padL - 5} y={h - padY + 2} textAnchor="end" fill="rgba(148,163,184,0.7)" fontSize="9" fontFamily="JetBrains Mono, monospace">
          {formatMoney(minVal)}
        </text>
        <path d={line} fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinecap="round" />
        {hoverIdx !== null && (
          <circle cx={xAt(hoverIdx)} cy={yAt(vals[hoverIdx])} r="3.5" fill={strokeColor} />
        )}
      </svg>
    </div>
  );
};

const EnergyMixBar: React.FC<{ stats: TickStats }> = ({ stats }) => {
  const segments = [
    { label: 'Solar', mw: stats.solarMW, color: '#facc15' },
    { label: 'Eólica', mw: stats.windMW, color: '#38bdf8' },
    { label: 'Hidro', mw: stats.hydroMW, color: '#06b6d4' },
    { label: 'Geo', mw: stats.geoMW, color: '#fb923c' },
    { label: 'Fusión', mw: stats.fusionMW, color: '#e879f9' },
    { label: 'Gas', mw: stats.gasMW, color: '#f97316' },
    { label: 'Import.', mw: stats.importedMW, color: '#f43f5e' },
  ].filter((s) => s.mw > 0.2);

  const total = segments.reduce((sum, s) => sum + s.mw, 0);

  return (
    <div className="rounded-xl bg-slate-900/60 p-3">
      <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <span>Mix Energético en Vivo</span>
        <span className={`font-mono-num ${total === 0 ? 'text-slate-500' : stats.cleanRatio >= 0.85 ? 'text-emerald-400' : 'text-amber-400'}`}>
          {total === 0 ? 'Sin energía' : `${Math.round(stats.cleanRatio * 100)}% limpio`}
        </span>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
        {total > 0 &&
          segments.map((s) => (
            <div
              key={s.label}
              title={`${s.label}: ${s.mw.toFixed(1)} MW`}
              style={{
                width: `${(s.mw / total) * 100}%`,
                backgroundColor: s.color,
              }}
              className="h-full transition-all duration-150"
            />
          ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono-num text-[10px]">
        {segments.length === 0 ? (
          <span className="text-slate-500">Sin generación activa</span>
        ) : (
          segments.map((s) => (
            <span key={s.label} className="flex items-center gap-1 text-slate-300">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label} {s.mw.toFixed(0)} MW
            </span>
          ))
        )}
      </div>
    </div>
  );
};

export const SideDrawer: React.FC = () => {
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const game = useGameStore((s) => s.game);
  const acceptContract = useGameStore((s) => s.acceptContract);
  const researchTech = useGameStore((s) => s.researchTech);
  const takeLoan = useGameStore((s) => s.takeLoan);
  const repayLoan = useGameStore((s) => s.repayLoan);
  const setBatteryMode = useGameStore((s) => s.setBatteryMode);
  const toggleAutoImport = useGameStore((s) => s.toggleAutoImport);
  const repairAllBuildings = useGameStore((s) => s.repairAllBuildings);

  if (!activeDrawer) return null;

  const hasActiveContract = game.contracts.some((c) => c.status === 'active');
  const hasArbitrageTech = game.unlockedTechIds.includes('spot_arbitrage');
  const activeNode = game.activeResearchId ? TECH_MAP[game.activeResearchId] : null;
  const activeProg = activeNode ? game.researchProgress[activeNode.id] ?? 0 : 0;

  // Fleet repair calculation
  const repairDiscount = game.unlockedTechIds.includes('cyber_firewall') ? 0.65 : 1;
  let damagedCount = 0;
  let totalRepairCost = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const b = game.grid[y][x].building;
      if (b && (b.condition ?? 100) < 95) {
        damagedCount++;
        totalRepairCost += Math.max(
          15,
          Math.round(getRepairCost(b.type, b.level, b.condition ?? 100) * repairDiscount)
        );
      }
    }
  }

  const batteryModeOptions: { id: BatteryMode; title: string; desc: string; locked?: boolean }[] = [
    {
      id: 'auto',
      title: 'Equilibrio',
      desc: 'Carga sobrantes y cubre cualquier déficit.',
    },
    {
      id: 'reserve',
      title: 'Reserva',
      desc: 'Guarda carga solo para crisis o red < 62%.',
    },
    {
      id: 'arbitrage',
      title: 'Arbitraje',
      desc: 'Compra barato (≤$9) y vende en pico (≥$15.5).',
      locked: !hasArbitrageTech,
    },
  ];

  const branches: { id: TechBranch; label: string }[] = [
    { id: 'generation', label: 'Generación Avanzada' },
    { id: 'storage', label: 'Almacenamiento y Eólica' },
    { id: 'grid', label: 'Red Inteligente y Mercado' },
    { id: 'resilience', label: 'Resiliencia ante Desastres' },
  ];

  return (
    <aside className="pointer-events-auto fixed inset-x-2 bottom-[96px] top-[102px] z-30 flex flex-col overflow-hidden rounded-2xl glass-panel-strong animate-slide-in-right sm:inset-x-auto sm:bottom-[132px] sm:right-3 sm:top-20 sm:w-[430px] sm:max-w-[calc(100vw-24px)]">
      {/* Header Tabs */}
      <div className="flex items-center justify-between border-b border-slate-700/60 px-3 py-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveDrawer('contracts')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              activeDrawer === 'contracts'
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> Contratos
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer('tech')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              activeDrawer === 'tech'
                ? 'bg-violet-500/20 text-violet-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" /> I+D
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer('finance')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              activeDrawer === 'finance'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" /> Finanzas
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActiveDrawer(null)}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="custom-scroll flex-1 overflow-y-auto p-4">
        {activeDrawer === 'contracts' && (
          <div className="space-y-3">
            <div className="text-xs text-slate-400">
              Cada contrato introduce compromisos reales: carga adicional, reserva MWh o cero carbono. Solo 1 activo a la vez.
            </div>
            {game.contracts.map((c: Contract) => {
              const isActive = c.status === 'active';
              const pct =
                c.kind === 'battery_reserve' && c.targetMWh
                  ? Math.min(100, (game.batteryChargeMWh / c.targetMWh) * 100)
                  : Math.min(100, (c.elapsedHours / c.durationHours) * 100);
              const avgStab = c.ticks > 0 ? Math.round(c.stabilitySum / c.ticks) : 100;
              const diffColor =
                c.difficulty === 'easy'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : c.difficulty === 'medium'
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-rose-500/15 text-rose-300';
              const diffLabel =
                c.difficulty === 'easy' ? 'Estándar' : c.difficulty === 'medium' ? 'Exigente' : 'Élite';

              return (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3.5 transition ${
                    isActive
                      ? 'border-cyan-400/50 bg-cyan-500/10'
                      : 'border-slate-700/60 bg-slate-900/55'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-100">
                        {c.kind === 'zero_carbon' && <Leaf className="h-3.5 w-3.5 text-emerald-400" />}
                        {c.kind === 'battery_reserve' && <BatteryCharging className="h-3.5 w-3.5 text-cyan-400" />}
                        {c.kind === 'stability_load' && <Zap className="h-3.5 w-3.5 text-amber-400" />}
                        <span>{c.title}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{c.description}</p>
                    </div>
                    <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${diffColor}`}>
                      {diffLabel}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-2.5 text-[11px]">
                    <span className="flex items-center gap-1 text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-cyan-400" /> {c.durationHours}h
                    </span>
                    {c.extraDemandMW > 0 && (
                      <span className="flex items-center gap-1 font-semibold text-amber-300">
                        <TrendingUp className="h-3.5 w-3.5" /> +{c.extraDemandMW} MW carga
                      </span>
                    )}
                    {c.kind === 'battery_reserve' && c.targetMWh ? (
                      <span className="flex items-center gap-1 font-semibold text-emerald-300">
                        <BatteryCharging className="h-3.5 w-3.5" /> Meta: {c.targetMWh} MWh
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-slate-300">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Red ≥ {c.minStability}%
                      </span>
                    )}
                    {c.kind === 'zero_carbon' && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Sin Gas / Import.
                      </span>
                    )}
                  </div>

                  {isActive && (
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between font-mono-num text-[10px]">
                        <span className="text-cyan-300">
                          {c.elapsedHours.toFixed(1)} / {c.durationHours}h
                        </span>
                        {c.kind === 'battery_reserve' && c.targetMWh ? (
                          <span className="text-emerald-300">
                            {Math.round(game.batteryChargeMWh)} / {c.targetMWh} MWh
                          </span>
                        ) : c.violatedZeroCarbon ? (
                          <span className="font-bold text-rose-400">¡Incumplido: Carbono!</span>
                        ) : (
                          <span className={avgStab >= c.minStability ? 'text-emerald-400' : 'text-rose-400'}>
                            Estab. media: {avgStab}%
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-slate-700/50 pt-2.5">
                    <div className="font-mono-num text-[11px]">
                      <span className="font-bold text-amber-300">
                        +${c.rewardCash} · +{c.rewardRP} I+D
                      </span>
                      <span className="ml-2 text-rose-400/90">Multa -${c.penaltyCash}</span>
                    </div>
                    {!isActive ? (
                      <button
                        type="button"
                        disabled={hasActiveContract}
                        onClick={() => acceptContract(c.id)}
                        className="rounded-lg bg-cyan-500 px-3 py-1 text-xs font-bold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Aceptar
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-400">En curso</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeDrawer === 'tech' && (
          <div className="space-y-4">
            {/* Active Research Status Banner */}
            <div className="rounded-xl bg-violet-500/12 p-3 ring-1 ring-violet-400/30">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-violet-200">
                  {activeNode ? `Investigando: ${activeNode.name}` : 'Sin proyecto activo'}
                </span>
                <span className="font-mono-num text-[11px] text-violet-300">
                  +{(game.lastTickStats.rpPerHour + 0.35).toFixed(1)} I+D/h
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
                      {activeProg.toFixed(1)} / {activeNode.costRP} I+D
                    </span>
                    <span>Reserva bonus: {game.researchPoints.toFixed(0)} I+D</span>
                  </div>
                </>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  Financia una tecnología para investigarla con el tiempo. Construye Centros de I+D para acelerar. (Reserva: {Math.floor(game.researchPoints)} I+D)
                </p>
              )}
            </div>

            {branches.map((branch) => {
              const nodes = TECH_TREE.filter((n) => n.branch === branch.id);
              return (
                <div key={branch.id} className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {branch.label}
                  </div>
                  {nodes.map((node: TechNode) => {
                    const unlocked = game.unlockedTechIds.includes(node.id);
                    const isActive = game.activeResearchId === node.id;
                    const alreadyPaid = game.researchPaid.includes(node.id);
                    const prog = game.researchProgress[node.id] ?? 0;
                    const progPct = Math.min(100, Math.round((prog / node.costRP) * 100));
                    const excluded = Boolean(
                      node.exclusiveWith &&
                        (game.unlockedTechIds.includes(node.exclusiveWith) ||
                          game.researchPaid.includes(node.exclusiveWith) ||
                          game.activeResearchId === node.exclusiveWith)
                    );
                    const check = canStartResearch(game, node.id);

                    return (
                      <div
                        key={node.id}
                        className={`rounded-xl border p-3 transition ${
                          unlocked
                            ? 'border-emerald-500/40 bg-emerald-500/10'
                            : isActive
                            ? 'border-violet-400 bg-violet-500/15 ring-1 ring-violet-400/50'
                            : excluded
                            ? 'border-rose-900/50 bg-slate-950/60 opacity-45'
                            : check.ok || alreadyPaid
                            ? 'border-slate-700/70 bg-slate-900/60'
                            : 'border-slate-800/60 bg-slate-950/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
                              {unlocked ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                              ) : excluded ? (
                                <Ban className="h-3.5 w-3.5 text-rose-400" />
                              ) : !check.ok && !isActive && !alreadyPaid ? (
                                <Lock className="h-3.5 w-3.5 text-slate-500" />
                              ) : null}
                              {node.name}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400">{node.description}</p>
                            {node.requires && node.requires.length > 0 && !unlocked && (
                              <div className="mt-1 text-[10px] text-slate-500">
                                Req.: {node.requires.map((r) => TECH_MAP[r]?.name ?? r).join(' + ')}
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-bold text-violet-300">
                            {node.effectLabel}
                          </span>
                        </div>

                        {prog > 0 && !unlocked && (
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-violet-400"
                              style={{ width: `${progPct}%` }}
                            />
                          </div>
                        )}

                        {!unlocked && (
                          <div className="mt-2.5 flex items-center justify-between border-t border-slate-700/50 pt-2">
                            <span className="font-mono-num text-[11px] text-slate-300">
                              {alreadyPaid ? (
                                <span className="text-emerald-300">Pagada</span>
                              ) : (
                                `$${node.costCash}`
                              )}{' '}
                              · {Math.round(prog)}/{node.costRP} I+D
                            </span>
                            {isActive ? (
                              <span className="text-[11px] font-bold text-violet-300 animate-pulse-soft">
                                En curso ({progPct}%)
                              </span>
                            ) : excluded ? (
                              <span className="text-[10px] font-semibold text-rose-400">
                                Doctrina bloqueada
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={!check.ok}
                                onClick={() => researchTech(node.id)}
                                className="rounded-lg bg-violet-500 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-35"
                              >
                                {alreadyPaid ? 'Reanudar' : 'Iniciar'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {activeDrawer === 'finance' && (
          <div className="space-y-3">
            {/* Crystal-Clear Battery Dispatch Card */}
            <div className="rounded-xl border border-slate-700/60 bg-slate-900/65 p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  <BatteryCharging className="h-4 w-4" />
                  Despacho de Baterías
                </div>
                <span className="font-mono-num text-[10px] text-slate-400">
                  {Math.round(game.batteryChargeMWh)}/{Math.round(game.batteryCapacityMWh)} MWh
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {batteryModeOptions.map((opt) => {
                  const active = game.batteryMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBatteryMode(opt.id)}
                      className={`rounded-lg border p-2 text-left transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-50'
                          : opt.locked
                          ? 'border-slate-800 bg-slate-950/60 text-slate-500 opacity-65'
                          : 'border-slate-700/60 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>{opt.title}</span>
                        {opt.locked && <Lock className="h-3 w-3 text-violet-400" />}
                      </div>
                      <div className="mt-0.5 text-[9px] leading-tight text-slate-400">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-cyan-200">
                <span className="font-semibold text-slate-400">Ahora: </span>
                {game.lastTickStats.batteryStatus}
              </div>
            </div>

            {/* Crystal-Clear External Interconnect Card */}
            <div className="rounded-xl border border-slate-700/60 bg-slate-900/65 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  <PlugZap className="h-4 w-4" />
                  Respaldo Externo (Interconexión)
                </div>
                <button
                  type="button"
                  onClick={toggleAutoImport}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    game.autoImportEnabled
                      ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                      : 'bg-slate-800 text-slate-400 ring-1 ring-slate-600 hover:text-slate-200'
                  }`}
                >
                  {game.autoImportEnabled ? 'ACTIVADO' : 'DESACTIVADO'}
                </button>
              </div>
              <p className="mt-1.5 text-[10px] leading-snug text-slate-400">
                Si te faltan MW y las baterías se agotan, compra energía de emergencia a otra región a <span className="font-mono-num text-amber-300">${game.lastTickStats.importPrice}/MWh</span> (máx {game.lastTickStats.importCapMW} MW) para evitar apagones.
              </p>
              <div className="mt-2 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-cyan-200">
                <span className="font-semibold text-slate-400">Ahora: </span>
                {game.lastTickStats.importStatus}
              </div>
            </div>

            {/* Fleet Repair Banner (if any plants are damaged/worn) */}
            {damagedCount > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5">
                <div className="text-xs">
                  <div className="font-bold text-amber-200">
                    {damagedCount} planta{damagedCount > 1 ? 's' : ''} con desgaste/daño
                  </div>
                  <div className="text-[10px] text-amber-200/75">
                    El desgaste por debajo del 85% reduce su producción.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={game.cash < totalRepairCost}
                  onClick={repairAllBuildings}
                  className="flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
                >
                  <Wrench className="h-3.5 w-3.5" /> ${totalRepairCost}
                </button>
              </div>
            )}

            <EnergyMixBar stats={game.lastTickStats} />
            <PowerChart data={game.telemetry} />
            <CashSparkline data={game.telemetry} currentCash={game.cash} />

            {/* P&L Breakdown */}
            <div className="rounded-xl bg-slate-900/60 p-3 text-xs">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Estado de Resultados (por hora)
              </div>
              <div className="space-y-1.5 font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    Venta energía (${game.lastTickStats.spotPrice.toFixed(1)}/MWh)
                  </span>
                  <span className="text-emerald-400">+{formatMoney(game.lastTickStats.revenuePerHour)}</span>
                </div>
                {game.lastTickStats.exportRevPerHour > 0.5 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Exportación excedente</span>
                    <span className="text-emerald-300">+{formatMoney(game.lastTickStats.exportRevPerHour)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">
                    Bono energía limpia ({Math.round(game.lastTickStats.cleanRatio * 100)}%)
                  </span>
                  <span className="text-cyan-400">+{formatMoney(game.lastTickStats.subsidyPerHour)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Mantenimiento de red</span>
                  <span className="text-rose-400">-{formatMoney(game.lastTickStats.upkeepPerHour)}</span>
                </div>
                {game.lastTickStats.importCostPerHour > 0.5 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Importación / compra red</span>
                    <span className="text-rose-400">-{formatMoney(game.lastTickStats.importCostPerHour)}</span>
                  </div>
                )}
                {game.lastTickStats.carbonTaxPerHour > 0.5 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Impuesto al carbono (Gas)</span>
                    <span className="text-orange-400">-{formatMoney(game.lastTickStats.carbonTaxPerHour)}</span>
                  </div>
                )}
                {game.loanDebt > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Deuda (capital + interés)</span>
                    <span className="text-amber-400">
                      -{formatMoney(game.lastTickStats.loanRepayPerHour + game.lastTickStats.loanInterestPerHour)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-700/60 pt-1.5 font-bold">
                  <span className="text-slate-200">Flujo Neto</span>
                  <span className={game.lastTickStats.netCashflowPerHour >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatMoney(game.lastTickStats.netCashflowPerHour, true)}/h
                  </span>
                </div>
              </div>
            </div>

            {/* Credit Line */}
            <div className="rounded-xl bg-slate-900/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">Línea de Crédito</span>
                <span className="font-mono-num text-amber-300">
                  Deuda: {formatMoney(game.loanDebt)}
                </span>
              </div>
              <p className="mt-1 text-[10px] leading-snug text-slate-400">
                Interés 0.45%/h + amortización -$22/h · Límite $6,000.
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={takeLoan}
                  disabled={game.loanDebt >= 6000}
                  className="flex-1 rounded-lg bg-amber-500/20 py-1.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30 transition hover:bg-amber-500/30 disabled:opacity-40"
                >
                  Pedir +$2,500
                </button>
                {game.loanDebt > 0 && (
                  <button
                    type="button"
                    onClick={repayLoan}
                    disabled={game.cash <= 0}
                    className="flex-1 rounded-lg bg-emerald-500/20 py-1.5 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/30 transition hover:bg-emerald-500/30 disabled:opacity-40"
                  >
                    Liquidar deuda
                  </button>
                )}
              </div>
            </div>

            {/* Lifetime Metrics */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-900/50 p-2">
                <div className="text-[10px] uppercase text-slate-400">Contratos</div>
                <div className="font-mono-num text-sm font-bold text-cyan-300">
                  {game.stats.contractsCompleted}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/50 p-2">
                <div className="text-[10px] uppercase text-slate-400">Crisis sup.</div>
                <div className="font-mono-num text-sm font-bold text-emerald-300">
                  {game.stats.crisesSurvived}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/50 p-2">
                <div className="text-[10px] uppercase text-slate-400">Apagones</div>
                <div className="font-mono-num text-sm font-bold text-rose-400">
                  {game.stats.blackouts}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
