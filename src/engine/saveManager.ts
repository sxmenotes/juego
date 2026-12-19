import { GameState, GRID_SIZE } from '../types/game';

const SAVE_KEY = 'helios_grid_save_v1';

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
 * Parses v1, v2, or v3 saved JSON and migrates missing fields cleanly.
 */
export function parseSavedState(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (
      !parsed ||
      (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3) ||
      !Array.isArray(parsed.grid) ||
      parsed.grid.length !== GRID_SIZE ||
      typeof parsed.cash !== 'number' ||
      typeof parsed.day !== 'number' ||
      typeof parsed.hourOfDay !== 'number'
    ) {
      return null;
    }

    const migratedContracts = Array.isArray(parsed.contracts)
      ? parsed.contracts.map((c) => ({
          ...c,
          kind: c.kind ?? ('stability_load' as const),
          extraDemandMW: c.extraDemandMW ?? 0,
        }))
      : [];

    return {
      ...parsed,
      version: 3,
      difficulty: parsed.difficulty ?? 'challenge',
      trust: typeof parsed.trust === 'number' ? parsed.trust : 100,
      rationingEnabled: parsed.rationingEnabled ?? false,
      overdriveHoursLeft: parsed.overdriveHoursLeft ?? 0,
      overdriveCooldownHours: parsed.overdriveCooldownHours ?? 0,
      activeCrisis: parsed.activeCrisis ?? null,
      crisisCooldownHours:
        typeof parsed.crisisCooldownHours === 'number' ? parsed.crisisCooldownHours : 14,
      gameOver: parsed.gameOver ?? false,
      victoryAchieved: parsed.victoryAchieved ?? false,
      victoryDismissed: parsed.victoryDismissed ?? false,
      nextWeather2: parsed.nextWeather2 ?? 'cloudy',
      batteryMode: parsed.batteryMode ?? 'auto',
      autoImportEnabled: parsed.autoImportEnabled ?? true,
      activeBuffs: Array.isArray(parsed.activeBuffs) ? parsed.activeBuffs : [],
      activeEvent: parsed.activeEvent ?? null,
      eventCooldownHours:
        typeof parsed.eventCooldownHours === 'number' ? parsed.eventCooldownHours : 18,
      contracts: migratedContracts,
      lastTickStats: {
        demandMW: 16,
        contractDemandMW: 0,
        generationMW: 16,
        solarMW: 16,
        windMW: 0,
        gasMW: 0,
        hydroMW: 0,
        geoMW: 0,
        fusionMW: 0,
        importedMW: 0,
        exportedMW: 0,
        batteryDeltaMW: 0,
        deliveredMW: 16,
        netMW: 0,
        revenuePerHour: 0,
        exportRevPerHour: 0,
        importCostPerHour: 0,
        carbonTaxPerHour: 0,
        upkeepPerHour: 0,
        subsidyPerHour: 0,
        loanRepayPerHour: 0,
        netCashflowPerHour: 0,
        spotPrice: 14,
        cleanRatio: 1,
        rpPerHour: 0,
        maxChargeMW: 0,
        maxDischargeMW: 0,
        ...(parsed.lastTickStats ?? {}),
      },
      stats: {
        totalRevenue: 0,
        totalUpkeep: 0,
        totalSubsidies: 0,
        totalCarbonTax: 0,
        blackouts: 0,
        buildingsBuilt: 1,
        contractsCompleted: 0,
        eventsResolved: 0,
        peakDemandMW: 18,
        crisesSurvived: 0,
        cityTilesCount: 4,
        ...(parsed.stats ?? {}),
      },
      telemetry: Array.isArray(parsed.telemetry)
        ? parsed.telemetry.map((t) => ({ ...t, spotPrice: t.spotPrice ?? 14 }))
        : [],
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
