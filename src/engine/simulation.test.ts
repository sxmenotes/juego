import { describe, expect, it } from 'vitest';
import { getLevelOutputMult, getLevelUpkeep } from '../data/buildings';
import { parseSavedState, serializeState } from './saveManager';
import {
  canBuildOnTile,
  canBuyParcel,
  canStartResearch,
  computeGridMetrics,
  countUrbanTiles,
  createInitialState,
  expandCityFootprint,
  getBaseCityDemandMW,
  getCrisisIntensity,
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

describe('16x16 Map & Purchasable Parcels', () => {
  it('generates a 16x16 grid with only center 8x8 owned initially', () => {
    const state = createInitialState();
    expect(state.grid.length).toBe(16);
    expect(state.grid[0].length).toBe(16);
    expect(state.grid[7][7].owned).toBe(true); // city core
    expect(state.grid[0][0].owned).toBe(false); // outer corner
    expect(canBuildOnTile(state, 0, 0, 'solar').ok).toBe(false);
    // Adjacent parcel (0, 1) can be bought if player has enough cash
    expect(canBuyParcel(state, 0, 1).ok).toBe(true);
    // Diagonal corner parcel (0, 0) requires buying an adjacent parcel first
    expect(canBuyParcel(state, 0, 0).ok).toBe(false);
  });
});

describe('Synergy system', () => {
  it('grants +35% to Wind on Highland and +20% from adjacent Substation', () => {
    const state = createInitialState();
    // (4,4) is highland inside the starting owned zone
    state.grid[4][4].building = { id: 'w1', type: 'wind', level: 1, builtAtHour: 0, condition: 100 };
    const alone = getTileSynergies(state.grid, 4, 4, 'wind', []);
    expect(alone.totalMultiplier).toBeCloseTo(1.35, 4);

    state.grid[4][5].building = { id: 's1', type: 'substation', level: 1, builtAtHour: 0, condition: 100 };
    const boosted = getTileSynergies(state.grid, 4, 4, 'wind', []);
    expect(boosted.totalMultiplier).toBeCloseTo(1.55, 4);
    expect(boosted.linkedCoords.some((c) => c.x === 5 && c.y === 4)).toBe(true);
  });

  it('grants +25% research bonus to Research Lab adjacent to City', () => {
    const state = createInitialState();
    // (7,7) is city; (6,7) is plains adjacent to city
    const syn = getTileSynergies(state.grid, 6, 7, 'research_lab', []);
    expect(syn.totalMultiplier).toBeCloseTo(1.25, 4);
  });
});

describe('Battery dispatch modes (Auto, Reserve, Arbitrage)', () => {
  it('charges on surplus and discharges on deficit in auto mode', () => {
    const state = createInitialState();
    state.weather = 'clear';
    state.hourOfDay = 12.5;
    state.grid[9][6].building = { id: 'sol-a', type: 'solar', level: 2, builtAtHour: 0, condition: 100 };
    state.grid[9][8].building = { id: 'sol-b', type: 'solar', level: 2, builtAtHour: 0, condition: 100 };
    state.grid[10][7].building = { id: 'bat-a', type: 'battery', level: 1, builtAtHour: 0, condition: 100 };
    state.batteryChargeMWh = 0;

    const afterCharge = simulateTick(state, 1.0);
    expect(afterCharge.batteryCapacityMWh).toBeCloseTo(55, 0);
    expect(afterCharge.batteryChargeMWh).toBeGreaterThan(0);

    const nightState = { ...afterCharge, hourOfDay: 0.5, batteryChargeMWh: 30 };
    const afterDischarge = simulateTick(nightState, 0.5);
    expect(afterDischarge.batteryChargeMWh).toBeLessThan(30);
    expect(afterDischarge.lastTickStats.batteryDeltaMW).toBeLessThan(0);
  });

  it('holds charge in Reserve mode during normal calm operation and discharges in emergency', () => {
    const state = createInitialState();
    state.grid[9][7].building = null;
    state.grid[10][7].building = { id: 'bat-a', type: 'battery', level: 1, builtAtHour: 0, condition: 100 };
    state.batteryCapacityMWh = 55;
    state.batteryChargeMWh = 40;
    state.batteryMode = 'reserve';
    state.stability = 95;
    state.autoImportEnabled = false;

    const held = simulateTick(state, 0.2);
    expect(held.batteryChargeMWh).toBeCloseTo(40, 1);

    // Drop stability below emergency threshold -> Reserve discharges!
    const emergency = simulateTick({ ...state, stability: 50 }, 0.2);
    expect(emergency.batteryChargeMWh).toBeLessThan(40);
  });

  it('sells stored energy during peak hours in Arbitrage mode when tech is unlocked', () => {
    const state = createInitialState();
    state.unlockedTechIds = ['spot_arbitrage'];
    state.grid[10][7].building = { id: 'b1', type: 'battery', level: 1, builtAtHour: 0, condition: 100 };
    state.grid[9][8].building = { id: 'g1', type: 'geothermal', level: 3, builtAtHour: 0, condition: 100 };
    state.batteryCapacityMWh = 55;
    state.batteryChargeMWh = 40;
    state.batteryMode = 'arbitrage';
    state.hourOfDay = 19.5; // peak price!

    const after = simulateTick(state, 0.5);
    expect(after.batteryChargeMWh).toBeLessThan(40);
    expect(after.lastTickStats.exportRevPerHour).toBeGreaterThan(0);
  });
});

describe('Time-based Research & Exclusive Doctrines', () => {
  it('advances active research over time using labs and enforces exclusive doctrines', () => {
    const state = createInitialState();
    state.grid[7][6].building = { id: 'lab-1', type: 'research_lab', level: 2, builtAtHour: 0, condition: 100 };
    state.activeResearchId = 'perovskite';
    state.researchPaid = ['perovskite'];

    // Exclusive doctrine (aero_blades) cannot be started while perovskite is paid/active
    expect(canStartResearch(state, 'aero_blades').ok).toBe(false);

    // After 5 hours, progress grows and eventually unlocks
    const mid = simulateTick(state, 2.0);
    expect(mid.researchProgress['perovskite']).toBeGreaterThan(10);

    const done = simulateTick(mid, 6.0);
    expect(done.unlockedTechIds).toContain('perovskite');
    expect(done.activeResearchId).toBeNull();
  });
});

describe('Unbounded Demand, Economy & Disasters', () => {
  it('grows city demand continuously with no upper level or day cap', () => {
    const d1 = getBaseCityDemandMW(1, 4, 3, 1, 'challenge', 1);
    const d10 = getBaseCityDemandMW(10, 14, 5, 10, 'challenge', 1);
    const d18 = getBaseCityDemandMW(18, 22, 6, 25, 'challenge', 1);
    expect(d10).toBeGreaterThan(d1 * 4);
    expect(d18).toBeGreaterThan(d10 * 3);
  });

  it('expands city footprint dynamically even when adjacent tile is occupied', () => {
    const state = createInitialState();
    state.grid[7][6].building = { id: 'blocker', type: 'solar', level: 1, builtAtHour: 0, condition: 100 };
    const before = countUrbanTiles(state.grid);
    const expanded = expandCityFootprint(state.grid, 2);
    const after = countUrbanTiles(expanded.grid);
    expect(expanded.expandedCity).toBe(true);
    expect(after.cityTiles).toBe(before.cityTiles + 1);
  });

  it('ramps crises smoothly from warning (0%) into active phase and applies onset damage', () => {
    const state = createInitialState();
    state.activeCrisis = {
      id: 'eq-1',
      kind: 'earthquake',
      title: 'Temblor Sísmico',
      description: 'Impacto sísmico',
      prepTip: 'Guarda fondos',
      phase: 'warning',
      warningHoursLeft: 0.5,
      hoursLeft: 6,
      durationHours: 6,
      onsetDamageCount: 1,
      demandMult: 1.2,
    };

    expect(getCrisisIntensity(state.activeCrisis)).toBe(0);
    const afterImpact = simulateTick(state, 0.6);
    expect(afterImpact.activeCrisis?.phase).toBe('active');
    expect(afterImpact.grid[9][7].building?.condition).toBeLessThan(95);
  });

  it('applies carbon tax, industrial synergy, and drops clean subsidy when Gas runs', () => {
    const state = createInitialState();
    state.grid[9][7].building = null;
    // (5,9) is orthogonally adjacent to industrial tile (5,10) -> +15%
    state.grid[9][5].building = { id: 'g1', type: 'gas', level: 1, builtAtHour: 0, condition: 100 };
    const after = simulateTick(state, 1.0);
    expect(after.lastTickStats.gasMW).toBeCloseTo(27.6, 1);
    expect(after.lastTickStats.cleanRatio).toBeLessThan(0.5);
    expect(after.lastTickStats.subsidyPerHour).toBe(0);
    expect(after.lastTickStats.carbonTaxPerHour).toBeGreaterThan(0);
  });

  it('charges real interest on debt, supports rationing/overdrive, and triggers gameOver at 0% trust', () => {
    const state = createInitialState();
    state.loanDebt = 2500;
    const withLoan = simulateTick(state, 1.0);
    expect(withLoan.lastTickStats.loanInterestPerHour).toBeGreaterThan(0);

    const normal = computeGridMetrics(state);
    const boosted = computeGridMetrics({ ...state, overdriveHoursLeft: 6 });
    expect(boosted.generationMW).toBeCloseTo(normal.generationMW * 1.35, 1);

    const normalPeak = getTimeDemandMultiplier(19.8, false);
    const shavedPeak = getTimeDemandMultiplier(19.8, true);
    expect(shavedPeak).toBeLessThan(normalPeak);

    const middayPrice = getSpotPricePerMWh(13, 'clear', false, 'challenge');
    const eveningPrice = getSpotPricePerMWh(19.5, 'clear', false, 'challenge');
    expect(eveningPrice).toBeGreaterThan(middayPrice * 2);

    const doomed = simulateTick({ ...state, trust: 2, rationingEnabled: true }, 1.0);
    expect(doomed.trust).toBe(0);
    expect(doomed.gameOver).toBe(true);
    expect(doomed.speed).toBe(0);
  });

  it('allows Floating Solar on owned river tiles only after unlocking floating_solar tech', () => {
    const state = createInitialState();
    // Make river tile (11, 7) owned for test
    state.grid[7][11].owned = true;
    state.grid[7][11].terrain = 'river';
    expect(canBuildOnTile(state, 11, 7, 'solar').ok).toBe(false);
    state.unlockedTechIds.push('floating_solar');
    expect(canBuildOnTile(state, 11, 7, 'solar').ok).toBe(true);
  });

  it('increases output/upkeep with upgrades and round-trips v4 saves cleanly', () => {
    const state = createInitialState();
    state.hourOfDay = 12.5;
    state.weather = 'clear';
    const m1 = computeGridMetrics(state);
    state.grid[9][7].building = { id: 'starter-solar-1', type: 'solar', level: 2, builtAtHour: 0, condition: 100 };
    const m2 = computeGridMetrics(state);
    expect(m2.solarMW / m1.solarMW).toBeCloseTo(getLevelOutputMult(2), 2);
    expect(m2.upkeepPerHour).toBeGreaterThan(getLevelUpkeep('solar', 1));

    state.cash = 3456;
    state.parcelsBought = 2;
    const loaded = parseSavedState(serializeState(state));
    expect(loaded).not.toBeNull();
    expect(loaded?.cash).toBe(3456);
    expect(loaded?.parcelsBought).toBe(2);
    expect(loaded?.grid.length).toBe(16);
  });
});
