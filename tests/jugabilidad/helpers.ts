import { expect, Page } from '@playwright/test';
import type { BuildingType, Difficulty, GameState } from '../../src/types/game';

export interface GameTestBridge {
  getState: () => GameState;
  setState: (patch: Partial<GameState>) => void;
  tick: (hours?: number, steps?: number) => void;
  actions: {
    startNewGame: (d?: Difficulty) => void;
    buildOnTile: (x: number, y: number) => boolean;
    demolishTile: (x: number, y: number) => boolean;
    repairTile: (x: number, y: number) => boolean;
    repairAllBuildings: () => number;
    buyParcel: (px: number, py: number) => boolean;
    selectTool: (t: BuildingType | 'demolish' | null) => void;
    researchTech: (id: string) => void;
    acceptContract: (id: string) => void;
    claimMission: (id: string) => void;
    setSpeed: (spd: 0 | 1 | 2 | 4) => void;
    toggleRationing: () => void;
    triggerOverdrive: () => void;
    takeLoan: () => void;
    repayLoan: () => void;
    resetGame: () => void;
    saveGame: () => void;
  };
}

export const SAVE_KEY = 'helios_grid_save_v5';

export function attachErrorCollectors(page: Page): string[] {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`console.error: ${m.text()}`);
  });
  return errores;
}

export async function abrirJuego(
  page: Page,
  options: { difficulty?: Difficulty; clearStorage?: boolean; installClock?: boolean } = {}
): Promise<void> {
  const { difficulty = 'challenge', clearStorage = true, installClock = false } = options;

  if (installClock) {
    await page.clock.install({ time: new Date('2026-01-01T10:00:00') });
  }

  await page.goto('/?test');

  if (clearStorage) {
    await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
    await page.reload();
  }

  const diffBtn = page.getByTestId(`difficulty-${difficulty}`);
  if (await diffBtn.isVisible()) {
    await diffBtn.click();
  }
  const startBtn = page.getByTestId('start-game-btn');
  await expect(startBtn).toBeVisible();
  await startBtn.click();
  await expect(page.getByTestId('welcome-modal')).toBeHidden();
}

export async function getState(page: Page): Promise<GameState> {
  return page.evaluate(() => {
    const g = (window as unknown as { __game?: GameTestBridge }).__game;
    if (!g) throw new Error('window.__game no está disponible');
    return g.getState();
  });
}

export async function setState(page: Page, patch: Partial<GameState>): Promise<void> {
  await page.evaluate((p) => {
    const g = (window as unknown as { __game?: GameTestBridge }).__game;
    if (!g) throw new Error('window.__game no está disponible');
    g.setState(p);
  }, patch);
}

export async function avanzarHoras(page: Page, hours: number, steps = Math.max(4, Math.ceil(hours * 4))): Promise<void> {
  await page.evaluate(
    ({ h, s }) => {
      const g = (window as unknown as { __game?: GameTestBridge }).__game;
      if (!g) throw new Error('window.__game no está disponible');
      g.tick(h, s);
    },
    { h: hours, s: steps }
  );
}

export async function comprarEdificio(
  page: Page,
  type: BuildingType,
  x: number,
  y: number
): Promise<boolean> {
  return page.evaluate(
    ({ t, gx, gy }) => {
      const w = window as unknown as {
        __game?: GameTestBridge & { getTool?: () => string | null };
      };
      const g = w.__game;
      if (!g) throw new Error('window.__game no está disponible');
      // Select tool without accidentally toggling it off if already active
      g.actions.selectTool(null);
      g.actions.selectTool(t);
      return g.actions.buildOnTile(gx, gy);
    },
    { t: type, gx: x, gy: y }
  );
}

export function assertEstadoSano(state: GameState): void {
  expect(Number.isFinite(state.cash)).toBe(true);
  expect(state.cash).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(state.stability)).toBe(true);
  expect(state.stability).toBeGreaterThanOrEqual(0);
  expect(state.stability).toBeLessThanOrEqual(100);
  expect(Number.isFinite(state.trust)).toBe(true);
  expect(state.trust).toBeGreaterThanOrEqual(0);
  expect(state.trust).toBeLessThanOrEqual(100);
  expect(Number.isFinite(state.batteryChargeMWh)).toBe(true);
  expect(state.batteryChargeMWh).toBeGreaterThanOrEqual(0);
  expect(state.batteryChargeMWh).toBeLessThanOrEqual(state.batteryCapacityMWh + 0.001);
  expect(Number.isFinite(state.lastTickStats.demandMW)).toBe(true);
  expect(Number.isFinite(state.lastTickStats.generationMW)).toBe(true);
  expect(Number.isFinite(state.lastTickStats.netCashflowPerHour)).toBe(true);
}
