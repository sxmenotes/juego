import React, { useState } from 'react';
import { BatteryCharging, Play, RotateCcw, Sun, Zap } from 'lucide-react';
import { DIFFICULTY_META } from '../data/crises';
import { useGameStore } from '../store/useGameStore';
import { Difficulty } from '../types/game';

export const WelcomeModal: React.FC = () => {
  const showWelcome = useGameStore((s) => s.showWelcome);
  const hasSave = useGameStore((s) => s.hasSave);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const continueSavedGame = useGameStore((s) => s.continueSavedGame);
  const [difficulty, setDifficulty] = useState<Difficulty>('challenge');

  if (!showWelcome) return null;

  return (
    <div
      data-testid="welcome-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-md animate-fade-in sm:p-4"
    >
      <div className="glass-panel-strong relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-cyan-500/30 p-5 text-center shadow-2xl custom-scroll sm:p-7">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-cyan-500/20 blur-3xl" />

        <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-emerald-500 text-slate-950 shadow-xl shadow-cyan-500/30">
          <Zap className="h-8 w-8 fill-slate-950" />
        </div>

        <h1 className="relative font-display mt-4 text-3xl font-bold tracking-tight text-slate-50">
          HELIOS <span className="text-cyan-400">GRID</span>
        </h1>
        <p className="relative mt-1.5 text-sm text-slate-300">
          Expansión Urbana, Crisis de Red y Energía Limpia
        </p>

        <div className="relative mt-5 grid grid-cols-3 gap-2.5 text-left">
          <div className="rounded-2xl bg-slate-900/70 p-3 ring-1 ring-slate-700/60">
            <Sun className="h-5 w-5 text-amber-400" />
            <div className="mt-2 text-xs font-bold text-slate-100">Genera</div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              Combina solar, eólica, gas, hidro y fusión limpia.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-900/70 p-3 ring-1 ring-slate-700/60">
            <BatteryCharging className="h-5 w-5 text-emerald-400" />
            <div className="mt-2 text-xs font-bold text-slate-100">Almacena</div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              Usa baterías en equilibrio o arbitraje spot.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-900/70 p-3 ring-1 ring-slate-700/60">
            <Zap className="h-5 w-5 text-rose-400" />
            <div className="mt-2 text-xs font-bold text-slate-100">Sobrevive</div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
              Afronta crisis de red con Racionamiento u Overdrive.
            </p>
          </div>
        </div>

        {/* Difficulty Selector */}
        <div className="relative mt-5">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Dificultad
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['normal', 'challenge', 'extreme'] as Difficulty[]).map((d) => {
              const active = difficulty === d;
              return (
                <button
                  key={d}
                  type="button"
                  data-testid={`difficulty-${d}`}
                  onClick={() => setDifficulty(d)}
                  className={`rounded-xl border px-2 py-2 text-center transition ${
                    active
                      ? d === 'extreme'
                        ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                        : d === 'challenge'
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                      : 'border-slate-700/60 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold">{DIFFICULTY_META[d].label}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400">
            {DIFFICULTY_META[difficulty].desc}
          </div>
        </div>

        <div className="relative mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {hasSave ? (
            <>
              <button
                type="button"
                data-testid="continue-game-btn"
                onClick={continueSavedGame}
                className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Continuar Partida
              </button>
              <button
                type="button"
                data-testid="start-game-btn"
                onClick={() => startNewGame(difficulty)}
                className="flex items-center justify-center gap-2 rounded-xl bg-slate-800/80 px-5 py-3 text-sm font-semibold text-slate-200 ring-1 ring-slate-700 transition hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Nueva Partida
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid="start-game-btn"
              onClick={() => startNewGame(difficulty)}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-8 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              Comenzar Partida
            </button>
          )}
        </div>

        <div className="relative mt-4 text-[10px] text-slate-500">
          <span className="sm:hidden">Táctil: Arrastrar mover · Pellizcar zoom · Tocar construir o comprar parcela</span>
          <span className="hidden sm:inline">Controles: Arrastrar mover · Rueda zoom · Espacio pausa · 1–9 construir · D&nbsp;demoler</span>
        </div>
      </div>
    </div>
  );
};
