import { describe, expect, it } from 'vitest';
import { getLevelOutputMult, getLevelUpkeep } from '../data/buildings';
import { parseSavedState, serializeState } from './saveManager';
import {
  canBuildOnTile,
  computeGridMetrics,
  countUrbanTiles,
  createInitialState,
  expandCityFootprint,
  getSolarCurve,
  getSpotPricePerMWh,
  getTimeDemandMultiplier,
  simulateTick,
} from './simulation';
import { getTileSynergies } from './synergies';

describe('Solar generation curve', () => {
  it('produces peak power near midday and zero at midnight', () => {
    expect(getSolarCurve(0)).toBe(0);
    expect(getSolarCurve(4)).toBe(0);
    expect(getSolarCurve(22)).toBe(0);
    expect(getSolarCurve(12.5)).toBeCloseTo(1, 2);
    expect(getSolarCurve(9)).toBeGreaterThan(0.5);
  });
});

describe('Synergy system', () => {
  it('grants +35% to Wind on Highland and +20% from adjacent Substation', () => {
    const state = createInitialState();
    // (1,1) is highland in our deterministic map
    state.grid[1][1].building = { id: 'w1', type: 'wind', level: 1, builtAtHour: 0 };
    const alone = getTileSynergies(state.grid, 1, 1, 'wind', []);
    expect(alone.totalMultiplier).toBeCloseTo(1.35, 4);

    // Place substation orthogonally adjacent at (2,1)
    state.grid[1][2].building = { id: 's1', type: 'substation', level: 1, builtAtHour: 0 };
    const boosted = getTileSynergies(state.grid, 1, 1, 'wind', []);
    expect(boosted.totalMultiplier).toBeCloseTo(1.55, 4);
    expect(boosted.linkedCoords.some((c) => c.x === 2 && c.y === 1)).toBe(true);
  });

  it('grants +25% research bonus to Research Lab adjacent to City', () => {
    const state = createInitialState();
    // (4,4) is city; (3,4) is plains adjacent to city
    const syn = getTileSynergies(state.grid, 3, 4, 'research_lab', []);
    expect(syn.totalMultiplier).toBeCloseTo(1.25, 4);
  });
});

describe('Battery charge and discharge physics', () => {
  it('charges batteries during surplus and discharges during deficit without exceeding bounds', () => {
    const state = createInitialState();
    state.weather = 'clear';
    state.hourOfDay = 12.5; // peak solar
    // Add 3 solar arrays + 1 battery
    state.grid[2][4].building = { id: 'sol-a', type: 'solar', level: 1, builtAtHour: 0 };
    state.grid[2][5].building = { id: 'sol-b', type: 'solar', level: 1, builtAtHour: 0 };
    state.grid[3][5].building = { id: 'bat-a', type: 'battery', level: 1, builtAtHour: 0 };
    state.batteryChargeMWh = 0;

    const afterCharge = simulateTick(state, 1.0);
    expect(afterCharge.batteryCapacityMWh).toBe(60);
    expect(afterCharge.batteryChargeMWh).toBeGreaterThan(0);
    expect(afterCharge.batteryChargeMWh).toBeLessThanOrEqual(60);
    expect(afterCharge.lastTickStats.batteryDeltaMW).toBeGreaterThan(0);

    // Move to midnight: solar is 0, battery must discharge
    const nightState = { ...afterCharge, hourOfDay: 0.5, batteryChargeMWh: 30 };
    const afterDischarge = simulateTick(nightState, 0.5);
    expect(afterDischarge.batteryChargeMWh).toBeLessThan(30);
    expect(afterDischarge.batteryChargeMWh).toBeGreaterThanOrEqual(0);
    expect(afterDischarge.lastTickStats.batteryDeltaMW).toBeLessThan(0);
  });
});

describe('Grid stability dynamics', () => {
  it('drops under deficit and recovers when supply meets demand', () => {
    const state = createInitialState();
    // Remove starter building & disable auto-import to force unmitigated deficit
    state.grid[6][4].building = null;
    state.autoImportEnabled = false;
    state.stability = 90;

    const afterDeficit = simulateTick(state, 0.5);
    expect(afterDeficit.stability).toBeLessThan(90);

    // Add a Hydro + Fusion power source to fully cover demand
    afterDeficit.grid[3][7].building = { id: 'h1', type: 'hydro', level: 3, builtAtHour: 0 };
    const afterRecovery = simulateTick(afterDeficit, 1.0);
    expect(afterRecovery.stability).toBeGreaterThan(afterDeficit.stability);
  });
});

describe('Building upgrades', () => {
  it('increases both output and upkeep accurately per level', () => {
    const state = createInitialState();
    state.grid[6][4].building = { id: 'sol-1', type: 'solar', level: 1, builtAtHour: 0 };
    state.hourOfDay = 12.5;
    state.weather = 'clear';
    const m1 = computeGridMetrics(state);

    state.grid[6][4].building = { id: 'sol-1', type: 'solar', level: 2, builtAtHour: 0 };
    const m2 = computeGridMetrics(state);

    expect(m2.solarMW / m1.solarMW).toBeCloseTo(getLevelOutputMult(2), 2);
    expect(m2.upkeepPerHour).toBeCloseTo(getLevelUpkeep('solar', 2), 2);
  });
});

describe('Save manager round-trip', () => {
  it('serializes and parses game state accurately', () => {
    const state = createInitialState();
    state.cash = 4321;
    state.day = 3;
    state.unlockedTechIds = ['perovskite'];

    const json = serializeState(state);
    const loaded = parseSavedState(json);
    expect(loaded).not.toBeNull();
    expect(loaded?.cash).toBe(4321);
    expect(loaded?.day).toBe(3);
    expect(loaded?.unlockedTechIds).toEqual(['perovskite']);
    expect(loaded?.grid.length).toBe(10);
  });
});

describe('v2.0 Tycoon Mechanics', () => {
  it('starts paused at 08:00 with Day 1 grace settings', () => {
    const state = createInitialState();
    expect(state.speed).toBe(0);
    expect(state.hourOfDay).toBe(8.0);
    expect(state.cash).toBeGreaterThanOrEqual(2400);
  });

  it('applies carbon tax, industrial synergy (+15%), and drops clean subsidy when Gas Turbine runs', () => {
    const state = createInitialState();
    state.grid[6][4].building = null;
    // (3,6) is orthogonally adjacent to industrial tile (3,7) -> +15% = 27.6 MW!
    state.grid[6][3].building = { id: 'g1', type: 'gas', level: 1, builtAtHour: 0 };
    const after = simulateTick(state, 1.0);
    expect(after.lastTickStats.gasMW).toBeCloseTo(27.6, 1);
    expect(after.lastTickStats.cleanRatio).toBeLessThan(0.5);
    expect(after.lastTickStats.subsidyPerHour).toBe(0);
    expect(after.lastTickStats.carbonTaxPerHour).toBeGreaterThan(0);
  });

  it('imports expensive emergency power up to the 18 MW interconnect cap when autoImportEnabled is true', () => {
    const state = createInitialState();
    state.grid[6][4].building = null; // zero generation
    state.autoImportEnabled = true;
    const withImport = simulateTick(state, 0.5);
    const noImport = simulateTick({ ...state, autoImportEnabled: false }, 0.5);
    expect(withImport.lastTickStats.importedMW).toBeCloseTo(18, 1);
    expect(withImport.lastTickStats.importCostPerHour).toBeGreaterThan(0);
    expect(withImport.stability).toBeGreaterThan(noImport.stability);
  });

  it('allows Solar on River tiles only after unlocking floating_solar tech', () => {
    const state = createInitialState();
    // (7, 0) is river
    expect(canBuildOnTile(state, 7, 0, 'solar').ok).toBe(false);
    state.unlockedTechIds.push('floating_solar');
    expect(canBuildOnTile(state, 7, 0, 'solar').ok).toBe(true);
  });

  it('shaves evening peak demand with demand_response and models 24h spot prices', () => {
    const normalPeak = getTimeDemandMultiplier(19.8, false);
    const shavedPeak = getTimeDemandMultiplier(19.8, true);
    expect(shavedPeak).toBeLessThan(normalPeak);

    const middayPrice = getSpotPricePerMWh(13, 'clear', false);
    const eveningPrice = getSpotPricePerMWh(19.5, 'clear', false);
    expect(eveningPrice).toBeGreaterThan(middayPrice * 2);
  });

  it('discharges stored energy to export revenue in Arbitrage mode during peak hours', () => {
    const state = createInitialState();
    state.grid[6][3].building = { id: 'b1', type: 'battery', level: 1, builtAtHour: 0 };
    state.grid[6][5].building = { id: 'h1', type: 'hydro', level: 3, builtAtHour: 0 };
    state.batteryCapacityMWh = 60;
    state.batteryChargeMWh = 40;
    state.batteryMode = 'arbitrage';
    state.hourOfDay = 19.5; // peak price!

    const after = simulateTick(state, 0.5);
    expect(after.batteryChargeMWh).toBeLessThan(40);
    expect(after.lastTickStats.exportRevPerHour).toBeGreaterThan(0);
  });
});

describe('v3.0 Expansion, Crises & Countermeasures', () => {
  it('dynamically expands city footprint even when (3,4) is occupied', () => {
    const state = createInitialState();
    state.grid[4][3].building = { id: 'blocker', type: 'solar', level: 1, builtAtHour: 0 };
    const before = countUrbanTiles(state.grid);
    const expanded = expandCityFootprint(state.grid, 2);
    const after = countUrbanTiles(expanded.grid);
    expect(expanded.expandedCity).toBe(true);
    expect(after.cityTiles).toBe(before.cityTiles + 1);
  });

  it('rationing cuts demand by 30% and drains Municipal Trust', () => {
    const base = createInitialState();
    const normal = simulateTick({ ...base, rationingEnabled: false }, 1.0);
    const rationed = simulateTick({ ...base, rationingEnabled: true }, 1.0);
    expect(rationed.lastTickStats.demandMW).toBeCloseTo(normal.lastTickStats.demandMW * 0.7, 1);
    expect(rationed.trust).toBeLessThan(normal.trust);
  });

  it('overdrive boosts generation by 35% and doubles upkeep', () => {
    const base = createInitialState();
    const normal = computeGridMetrics(base);
    const boosted = computeGridMetrics({ ...base, overdriveHoursLeft: 6 });
    expect(boosted.generationMW).toBeCloseTo(normal.generationMW * 1.35, 1);
    expect(boosted.upkeepPerHour).toBeCloseTo(normal.upkeepPerHour * 2, 1);
  });

  it('geomagnetic storm cuts emergency interconnect import to 0 MW', () => {
    const state = createInitialState();
    state.grid[6][4].building = null;
    state.autoImportEnabled = true;
    state.activeCrisis = {
      id: 'geo-1',
      kind: 'geomagnetic_storm',
      title: 'Tormenta Geomagnética',
      description: 'Sin interconexión',
      hoursLeft: 8,
      durationHours: 11,
      importCapMW: 0,
    };
    const after = simulateTick(state, 0.5);
    expect(after.lastTickStats.importedMW).toBe(0);
    expect(after.stability).toBeLessThan(100);
  });

  it('triggers gameOver and pauses when Municipal Trust collapses to 0%', () => {
    const state = createInitialState();
    state.trust = 2;
    state.rationingEnabled = true;
    const after = simulateTick(state, 1.0);
    expect(after.trust).toBe(0);
    expect(after.gameOver).toBe(true);
    expect(after.speed).toBe(0);
  });
});
