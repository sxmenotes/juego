import React from 'react';
import { Play, RotateCcw, ShieldOff, Trophy } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const EndgameModal: React.FC = () => {
  const game = useGameStore((s) => s.game);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const dismissVictory = useGameStore((s) => s.dismissVictory);

  const isGameOver = game.gameOver;
  const isVictory = game.victoryAchieved && !game.victoryDismissed && !game.gameOver;

  if (!isGameOver && !isVictory) return null;

  return (
    <div
      data-testid="endgame-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-md animate-fade-in sm:p-4"
    >
      <div
        className={`glass-panel-strong max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border p-5 text-center shadow-2xl custom-scroll sm:p-7 ${
          isGameOver ? 'border-rose-500/50' : 'border-emerald-400/50'
        }`}
      >
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
            isGameOver
              ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-400/40'
              : 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/40'
          }`}
        >
          {isGameOver ? <ShieldOff className="h-8 w-8" /> : <Trophy className="h-8 w-8" />}
        </div>

        <h2 className="font-display mt-4 text-2xl font-bold text-slate-50">
          {isGameOver ? 'Licencia Revocada' : '¡Metrópoli Sostenible!'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-300">
          {isGameOver
            ? 'La Confianza Municipal cayó al 0% debido a apagones o racionamiento prolongado.'
            : 'Alcanzaste Ciudad Nivel 10 manteniendo la confianza municipal por encima del 75%. La demanda seguirá creciendo en Modo Infinito.'}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2.5 text-left font-mono-num text-xs">
          <div className="rounded-xl bg-slate-900/70 p-3">
            <div className="text-[10px] uppercase text-slate-400">Días sobrevividos</div>
            <div className="mt-0.5 text-base font-bold text-slate-100">{game.day}</div>
          </div>
          <div className="rounded-xl bg-slate-900/70 p-3">
            <div className="text-[10px] uppercase text-slate-400">Ciudad / Distritos</div>
            <div className="mt-0.5 text-base font-bold text-cyan-300">
              Nv. {game.cityLevel} · {game.stats.cityTilesCount} dist.
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/70 p-3">
            <div className="text-[10px] uppercase text-slate-400">Demanda pico</div>
            <div className="mt-0.5 text-base font-bold text-amber-300">
              {Math.round(game.stats.peakDemandMW)} MW
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/70 p-3">
            <div className="text-[10px] uppercase text-slate-400">Crisis superadas</div>
            <div className="mt-0.5 text-base font-bold text-emerald-300">
              {game.stats.crisesSurvived}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          {isVictory && (
            <button
              type="button"
              onClick={dismissVictory}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              Modo Infinito
            </button>
          )}
          <button
            type="button"
            data-testid="retry-btn"
            onClick={() => startNewGame(game.difficulty)}
            className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 px-6 py-2.5 text-xs font-bold text-slate-100 ring-1 ring-slate-600 transition hover:bg-slate-700"
          >
            <RotateCcw className="h-4 w-4" />
            {isGameOver ? 'Reintentar' : 'Nueva Partida'}
          </button>
        </div>
      </div>
    </div>
  );
};
