import React from 'react';
import {
  Activity,
  BarChart3,
  BatteryCharging,
  Building2,
  FastForward,
  FileText,
  FlaskConical,
  Pause,
  Play,
  Settings,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { WEATHERS } from '../data/buildings';
import { TECH_MAP } from '../data/techTree';
import { useGameStore } from '../store/useGameStore';
import { GameSpeed } from '../types/game';
import { WeatherIcon } from './Icons';

function formatClock(hourOfDay: number): string {
  const h = Math.floor(hourOfDay) % 24;
  const m = Math.floor((hourOfDay % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatMoney(amount: number, showPlus = false): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded).toLocaleString('es-ES');
  if (rounded < 0) return `-$${abs}`;
  return `${showPlus ? '+' : ''}$${abs}`;
}

export const TopBar: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const activeDrawer = useGameStore((s) => s.activeDrawer);
  const soundMuted = useGameStore((s) => s.soundMuted);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const setActiveDrawer = useGameStore((s) => s.setActiveDrawer);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const setShowSettings = useGameStore((s) => s.setShowSettings);

  const stats = game.lastTickStats;
  const netCash = stats.netCashflowPerHour;
  const weatherMeta = WEATHERS[game.weather];
  const nextWeatherMeta = WEATHERS[game.nextWeather];
  const nextWeather2Meta = WEATHERS[game.nextWeather2];
  const hasWeatherRadar = game.unlockedTechIds.includes('weather_radar');
  const socPct =
    game.batteryCapacityMWh > 0
      ? Math.round((game.batteryChargeMWh / game.batteryCapacityMWh) * 100)
      : 0;
  const activeContract = game.contracts.find((c) => c.status === 'active');
  const activeTech = game.activeResearchId ? TECH_MAP[game.activeResearchId] : null;
  const activeTechPct = activeTech
    ? Math.min(100, Math.round(((game.researchProgress[activeTech.id] ?? 0) / activeTech.costRP) * 100))
    : 0;

  const stabColor =
    game.stability >= 80
      ? 'text-emerald-400'
      : game.stability >= 50
      ? 'text-amber-400'
      : 'text-rose-400';

  const stabBarColor =
    game.stability >= 80
      ? 'bg-emerald-400'
      : game.stability >= 50
      ? 'bg-amber-400'
      : 'bg-rose-500';

  const xpPct = Math.min(100, Math.round((game.cityXP / Math.max(1, game.cityXPToNext)) * 100));
  const trustColor =
    game.trust >= 70
      ? 'text-emerald-400'
      : game.trust >= 40
      ? 'text-amber-400'
      : 'text-rose-400';
  const trustBarColor =
    game.trust >= 70
      ? 'bg-emerald-400'
      : game.trust >= 40
      ? 'bg-amber-400'
      : 'bg-rose-500';

  const isSurplus = stats.netMW >= 0;
  const roundedNetMW = Math.round(stats.netMW) === 0 ? 0 : Math.round(stats.netMW);

  const cycleMobileSpeed = () => {
    const order: GameSpeed[] = [0, 1, 2, 4];
    const next = order[(order.indexOf(game.speed) + 1) % order.length];
    setSpeed(next);
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-1.5 p-2 sm:p-3">
      {/* Row 1: Main Bar */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        {/* Left: Brand + Cash + City Level */}
        <div className="pointer-events-auto glass-panel flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1.5 sm:gap-2.5 sm:px-3">
          <div className="flex items-center gap-1.5 border-r border-slate-700/60 pr-2 sm:gap-2 sm:pr-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-emerald-500 text-slate-950 shadow-lg shadow-cyan-500/20 sm:h-8 sm:w-8">
              <Zap className="h-3.5 w-3.5 fill-slate-950 sm:h-4 sm:w-4" />
            </div>
            <div className="leading-tight whitespace-nowrap">
              <div className="font-display hidden text-sm font-bold tracking-wide text-slate-100 sm:block">
                HELIOS <span className="text-cyan-400">GRID</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] font-medium text-slate-300 sm:text-slate-400">
                <Building2 className="h-3 w-3 text-cyan-400/80" />
                <span>Nv.{game.cityLevel}</span>
                <span className="hidden sm:inline">· {game.stats.cityTilesCount} dist.</span>
              </div>
              <div className="mt-0.5 h-1 w-12 overflow-hidden rounded-full bg-slate-800 sm:w-20">
                <div
                  className="h-full rounded-full bg-cyan-400 transition-all duration-200"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col leading-tight whitespace-nowrap">
            <div data-testid="topbar-cash" className="font-mono-num text-xs font-bold text-slate-100 sm:text-sm">
              {formatMoney(Math.floor(game.cash))}
            </div>
            <div
              data-testid="topbar-cashflow"
              className={`font-mono-num text-[10px] font-semibold sm:text-[11px] ${
                netCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(netCash, true)}/h
            </div>
          </div>
        </div>

        {/* Center: Live Grid Telemetry (Desktop >= lg) */}
        <div className="pointer-events-auto glass-panel hidden min-w-0 items-center gap-3 rounded-xl px-3 py-1.5 lg:flex">
          {/* Generation vs Demand */}
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Zap className={`h-4 w-4 shrink-0 ${isSurplus ? 'text-cyan-400' : 'text-amber-400'}`} />
            <div className="leading-tight">
              <div className="text-[9px] uppercase tracking-wider text-slate-400">
                Gen. / Demanda
              </div>
              <div className="font-mono-num flex items-center gap-1 text-xs font-semibold">
                <span className="text-cyan-300">{stats.generationMW.toFixed(0)}</span>
                <span className="text-slate-500">/</span>
                <span className="text-amber-300">{stats.demandMW.toFixed(0)} MW</span>
                <span
                  data-testid="topbar-netmw"
                  className={`ml-0.5 rounded px-1 py-0.5 text-[10px] font-bold ${
                    roundedNetMW >= 0
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {roundedNetMW > 0 ? '+' : ''}
                  {roundedNetMW}
                </span>
              </div>
            </div>
          </div>

          <div className="h-7 w-px bg-slate-700/60" />

          {/* Battery SoC */}
          <div className="flex items-center gap-2 whitespace-nowrap">
            <BatteryCharging
              className={`h-4 w-4 shrink-0 ${
                stats.batteryDeltaMW > 0.5
                  ? 'text-emerald-400'
                  : stats.batteryDeltaMW < -0.5
                  ? 'text-amber-400'
                  : 'text-slate-400'
              }`}
            />
            <div className="w-24 leading-tight">
              <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-400">
                <span>Batería</span>
                <span className="font-mono-num text-slate-200">
                  {game.batteryCapacityMWh > 0 ? `${socPct}%` : '—'}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    socPct > 50 ? 'bg-emerald-400' : socPct > 20 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${game.batteryCapacityMWh > 0 ? socPct : 0}%` }}
                />
              </div>
              <div className="font-mono-num mt-0.5 flex items-center justify-between text-[9px] text-slate-400">
                <span>
                  {Math.round(game.batteryChargeMWh)}/{Math.round(game.batteryCapacityMWh)} MWh
                </span>
                {Math.abs(stats.batteryDeltaMW) > 0.4 && (
                  <span className={stats.batteryDeltaMW > 0 ? 'text-emerald-400' : 'text-amber-400'}>
                    {stats.batteryDeltaMW > 0 ? '▲' : '▼'}
                    {Math.abs(stats.batteryDeltaMW).toFixed(0)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="h-7 w-px bg-slate-700/60" />

          {/* Stability */}
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Activity className={`h-3.5 w-3.5 shrink-0 ${stabColor}`} />
            <div className="w-[58px] leading-tight">
              <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-400">
                <span>Red</span>
                <span data-testid="topbar-stability" className={`font-mono-num font-bold ${stabColor}`}>
                  {Math.round(game.stability)}%
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${stabBarColor}`}
                  style={{ width: `${game.stability}%` }}
                />
              </div>
            </div>
          </div>

          <div className="h-7 w-px bg-slate-700/60" />

          {/* Municipal Trust */}
          <div className="flex items-center gap-1.5 whitespace-nowrap" title="Confianza Municipal — Si cae a 0%, pierdes la licencia">
            <Shield className={`h-3.5 w-3.5 shrink-0 ${trustColor}`} />
            <div className="w-[62px] leading-tight">
              <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-400">
                <span>Conf.</span>
                <span data-testid="topbar-trust" className={`font-mono-num font-bold ${trustColor}`}>
                  {Math.round(game.trust)}%
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${trustBarColor}`}
                  style={{ width: `${game.trust}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Clock, Weather, Speed, Drawers & Tools */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Desktop Clock & Speed */}
          <div className="glass-panel hidden items-center gap-2 rounded-xl px-2.5 py-1.5 md:flex">
            <div className="group relative leading-tight text-right whitespace-nowrap">
              <div className="font-mono-num flex items-center justify-end gap-1.5 text-xs font-bold text-slate-100">
                {game.speed === 0 && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold tracking-wider text-amber-300 ring-1 ring-amber-400/40 animate-pulse-soft">
                    PAUSA
                  </span>
                )}
                <span data-testid="topbar-clock">Día {game.day} · {formatClock(game.hourOfDay)}</span>
              </div>
              <div className="flex cursor-help items-center justify-end gap-1 text-[10px] text-slate-400">
                <span style={{ color: weatherMeta.color }} className="flex items-center gap-0.5 font-medium">
                  <WeatherIcon weather={game.weather} className="h-3 w-3" />
                  {weatherMeta.name}
                </span>
                <span>→</span>
                <span className="text-slate-400">
                  <WeatherIcon weather={game.nextWeather} className="h-3 w-3" />
                </span>
              </div>

              {/* Weather modifiers hover popover */}
              <div className="pointer-events-none invisible absolute right-0 top-full z-40 mt-2 w-60 rounded-xl p-3 text-left opacity-0 transition group-hover:visible group-hover:opacity-100 glass-panel-strong">
                <div className="flex items-center justify-between text-xs font-bold text-slate-100">
                  <span style={{ color: weatherMeta.color }} className="flex items-center gap-1.5">
                    <WeatherIcon weather={game.weather} className="h-3.5 w-3.5" />
                    {weatherMeta.name}
                  </span>
                  <span className="font-mono-num text-[10px] font-normal text-slate-400">
                    {Math.ceil(game.weatherHoursLeft)}h rest.
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono-num text-[10px]">
                  <span className="rounded bg-slate-900/70 px-1.5 py-1 text-amber-300">
                    Solar {Math.round(weatherMeta.solarMult * 100)}%
                  </span>
                  <span className="rounded bg-slate-900/70 px-1.5 py-1 text-sky-300">
                    Eólica {Math.round(weatherMeta.windMult * 100)}%
                  </span>
                  <span className="rounded bg-slate-900/70 px-1.5 py-1 text-rose-300">
                    Dem. {weatherMeta.demandMult >= 1 ? '+' : ''}{Math.round((weatherMeta.demandMult - 1) * 100)}%
                  </span>
                  <span className="rounded bg-slate-900/70 px-1.5 py-1 text-emerald-300">
                    Tarifa {weatherMeta.priceMult >= 1 ? '+' : ''}{Math.round((weatherMeta.priceMult - 1) * 100)}%
                  </span>
                </div>
                <div className="mt-2 border-t border-slate-700/60 pt-1.5 text-[10px] text-slate-400">
                  Próximo: <span className="font-semibold text-slate-200">{nextWeatherMeta.name}</span>
                  {hasWeatherRadar && (
                    <div className="mt-0.5 text-violet-300">
                      Radar 48h: <span className="font-semibold">{nextWeather2Meta.name}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-0.5 rounded-lg bg-slate-900/70 p-0.5">
              {([0, 1, 2, 4] as GameSpeed[]).map((spd) => {
                const active = game.speed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    data-testid={`speed-${spd}`}
                    onClick={() => setSpeed(spd)}
                    title={spd === 0 ? 'Pausa (Espacio)' : `Velocidad ${spd}x`}
                    className={`flex h-6 min-w-[26px] items-center justify-center rounded-md px-1 text-[11px] font-bold transition ${
                      active
                        ? 'bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-400/30'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                    }`}
                  >
                    {spd === 0 ? (
                      <Pause className="h-3 w-3" />
                    ) : spd === 1 ? (
                      <Play className="h-3 w-3" />
                    ) : spd === 4 ? (
                      <span className="flex items-center">
                        <FastForward className="h-3 w-3" />
                      </span>
                    ) : (
                      `${spd}x`
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile compact speed button (< md) */}
          <button
            type="button"
            data-testid="mobile-speed-btn"
            onClick={cycleMobileSpeed}
            title="Cambiar velocidad"
            className={`glass-panel flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-bold md:hidden ${
              game.speed === 0
                ? 'border-amber-400/60 text-amber-300 animate-pulse-soft'
                : 'text-cyan-300'
            }`}
          >
            {game.speed === 0 ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>II</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span className="font-mono-num">{game.speed}x</span>
              </>
            )}
          </button>

          {/* Drawer Navigation */}
          <div className="glass-panel flex items-center gap-0.5 rounded-xl p-1 sm:gap-1">
            <button
              type="button"
              data-testid="drawer-contracts-btn"
              onClick={() => setActiveDrawer('contracts')}
              title="Contratos"
              className={`relative flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition sm:h-auto sm:py-1.5 ${
                activeDrawer === 'contracts'
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/40'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">Contratos</span>
              {activeContract && (
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse-soft" />
              )}
            </button>

            <button
              type="button"
              data-testid="drawer-tech-btn"
              onClick={() => setActiveDrawer('tech')}
              title={activeTech ? `Investigando: ${activeTech.name} (${activeTechPct}%)` : 'Investigación (I+D)'}
              className={`flex h-7 items-center gap-1 rounded-lg px-1.5 text-xs font-semibold transition sm:h-auto sm:px-2 sm:py-1.5 ${
                activeDrawer === 'tech'
                  ? 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/40'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <FlaskConical className={`h-3.5 w-3.5 text-violet-400 ${activeTech ? 'animate-pulse-soft' : ''}`} />
              <span className="font-mono-num text-[11px]">
                {activeTech ? `${activeTechPct}%` : `${Math.floor(game.researchPoints)}`}
              </span>
            </button>

            <button
              type="button"
              data-testid="drawer-finance-btn"
              onClick={() => setActiveDrawer('finance')}
              title="Finanzas y Telemetría"
              className={`relative flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition sm:h-auto sm:py-1.5 ${
                activeDrawer === 'finance'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : game.cash < 350 && netCash < 0
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/70 animate-pulse-soft'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">Finanzas</span>
            </button>

            <div className="mx-0.5 hidden h-5 w-px bg-slate-700/60 sm:block" />

            <button
              type="button"
              onClick={toggleMute}
              title={soundMuted ? 'Activar sonido' : 'Silenciar'}
              className="hidden h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-100 sm:flex"
            >
              {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              title="Guardar / Ajustes"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Compact Mobile & Tablet Telemetry Strip (< lg) */}
      <div className="pointer-events-auto glass-panel flex items-center justify-between gap-2 overflow-x-auto rounded-xl px-2.5 py-1 text-[11px] no-scrollbar lg:hidden">
        <div className="font-mono-num flex shrink-0 items-center gap-1 whitespace-nowrap">
          <Zap className={`h-3 w-3 ${isSurplus ? 'text-cyan-400' : 'text-amber-400'}`} />
          <span className="font-bold text-cyan-300">{stats.generationMW.toFixed(0)}</span>
          <span className="text-slate-500">/</span>
          <span className="font-bold text-amber-300">{stats.demandMW.toFixed(0)}</span>
          <span className="text-[9px] text-slate-400">MW</span>
        </div>

        <div className="font-mono-num flex shrink-0 items-center gap-1 whitespace-nowrap">
          <BatteryCharging className="h-3 w-3 text-emerald-400" />
          <span className="font-semibold text-slate-200">
            {game.batteryCapacityMWh > 0 ? `${socPct}%` : '—'}
          </span>
        </div>

        <div className="font-mono-num flex shrink-0 items-center gap-1 whitespace-nowrap">
          <Activity className={`h-3 w-3 ${stabColor}`} />
          <span className={`font-bold ${stabColor}`}>{Math.round(game.stability)}%</span>
        </div>

        <div className="font-mono-num flex shrink-0 items-center gap-1 whitespace-nowrap">
          <Shield className={`h-3 w-3 ${trustColor}`} />
          <span className={`font-bold ${trustColor}`}>{Math.round(game.trust)}%</span>
        </div>

        <div className="font-mono-num flex shrink-0 items-center gap-1 whitespace-nowrap text-slate-200 md:hidden">
          <span style={{ color: weatherMeta.color }}>
            <WeatherIcon weather={game.weather} className="h-3 w-3" />
          </span>
          <span>
            D{game.day} {formatClock(game.hourOfDay)}
          </span>
        </div>
      </div>
    </header>
  );
};
