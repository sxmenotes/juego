import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { simulateTick } from './engine/simulation';
import { useGameStore } from './store/useGameStore';
import './index.css';

if (
  typeof window !== 'undefined' &&
  (new URLSearchParams(window.location.search).has('test') || import.meta.env.DEV)
) {
  (window as unknown as Record<string, unknown>).__game = {
    getState: () => structuredClone(useGameStore.getState().game),
    setState: (patch: Record<string, unknown>) =>
      useGameStore.setState((s) => ({ game: { ...s.game, ...patch } })),
    tick: (hours = 1, steps = 10) => {
      const dt = hours / steps;
      for (let i = 0; i < steps; i++) {
        useGameStore.setState((s) => ({ game: simulateTick(s.game, dt) }));
      }
    },
    actions: {
      startNewGame: (d?: 'normal' | 'challenge' | 'extreme') =>
        useGameStore.getState().startNewGame(d),
      buildOnTile: (x: number, y: number) => useGameStore.getState().buildOnTile(x, y),
      demolishTile: (x: number, y: number) => useGameStore.getState().demolishTile(x, y),
      repairTile: (x: number, y: number) => useGameStore.getState().repairTile(x, y),
      repairAllBuildings: () => useGameStore.getState().repairAllBuildings(),
      buyParcel: (px: number, py: number) => useGameStore.getState().buyParcel(px, py),
      selectTool: (t: Parameters<ReturnType<typeof useGameStore.getState>['selectTool']>[0]) =>
        useGameStore.getState().selectTool(t),
      researchTech: (id: string) => useGameStore.getState().researchTech(id),
      acceptContract: (id: string) => useGameStore.getState().acceptContract(id),
      claimMission: (id: string) => useGameStore.getState().claimMission(id),
      setSpeed: (spd: 0 | 1 | 2 | 4) => useGameStore.getState().setSpeed(spd),
      toggleRationing: () => useGameStore.getState().toggleRationing(),
      triggerOverdrive: () => useGameStore.getState().triggerOverdrive(),
      takeLoan: () => useGameStore.getState().takeLoan(),
      repayLoan: () => useGameStore.getState().repayLoan(),
      resetGame: () => useGameStore.getState().resetGame(),
      saveGame: () => useGameStore.getState().saveGame(),
    },
  };
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
