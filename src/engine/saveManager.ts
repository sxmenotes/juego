import { GameState, GRID_SIZE } from '../types/game';

const SAVE_KEY = 'helios_grid_save_v4';

export function hasSavedGame(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

export function serializeState(state: GameState): string {
  const clean: GameState = {
    ...state,
    pendingNotifications: [],
    pendingBlackoutEvent: false,
  };
  return JSON.stringify(clean);
}

/**
 * Parses v4 saved JSON cleanly (rejects incompatible legacy 10x10 grids so players start fresh on the 16x16 map).
 */
export function parseSavedState(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (
      !parsed ||
      parsed.version !== 4 ||
      !Array.isArray(parsed.grid) ||
      parsed.grid.length !== GRID_SIZE ||
      typeof parsed.cash !== 'number' ||
      typeof parsed.day !== 'number' ||
      typeof parsed.hourOfDay !== 'number'
    ) {
      return null;
    }

    return {
      ...parsed,
      activeResearchId: parsed.activeResearchId ?? null,
      researchProgress: parsed.researchProgress ?? {},
      researchPaid: Array.isArray(parsed.researchPaid) ? parsed.researchPaid : [],
      parcelsBought: typeof parsed.parcelsBought === 'number' ? parsed.parcelsBought : 0,
      demandGrowthMult: typeof parsed.demandGrowthMult === 'number' ? parsed.demandGrowthMult : 1,
      pendingNotifications: [],
      pendingBlackoutEvent: false,
    } as GameState;
  } catch {
    return null;
  }
}

export function saveGameToStorage(state: GameState): boolean {
  try {
    localStorage.setItem(SAVE_KEY, serializeState(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGameFromStorage(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return parseSavedState(raw);
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function downloadSaveFile(state: GameState): void {
  const json = serializeState(state);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `helios-grid-dia-${state.day}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
