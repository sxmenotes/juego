import { describe, expect, it } from 'vitest';
import {
  getBuildCostForLevel,
  getDemolishRefund,
  getLevelOutputMult,
  getLevelUpkeep,
  getResearchedBuildingLevel,
} from '../data/buildings';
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
  getBlendedWeather,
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
    expect(getSolarCurve(5)).toBe(0);
    expect(getSolarCurve(20)).toBe(0);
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
    // Adjacent parcel (0, 1) can be bought if player has enough cash ($1300)
    expect(canBuyParcel(state, 0, 1).ok).toBe(true);
    expect(canBuyParcel(state, 0, 1).cost).toBe(1300);
    // Diagonal corner parcel (0, 0) requires buying an adjacent parcel first
    expect(canBuyParcel(state, 0, 0).ok).toBe(false);
  });
});

describe('Synergy system & Substation levels', () => {
  it('grants +35% to Wind on Highland and scales Substation bonus by built level (+20% / +28% / +36%)', () => {
    const state = createInitialState();
    state.grid[4][4].building = { id: 'w1', type: 'wind', level: 1, builtAtHour: 0, condition: 100 };
    const alone = getTileSynergies(state.grid, 4, 4, 'wind', []);
    expect(alone.totalMultiplier).toBeCloseTo(1.35, 4);

    state.grid[4][5].building = { id: 's1', type: 'substation', level: 1, builtAtHour: 0, condition: 100 };
    const boostedLv1 = getTileSynergies(state.grid, 4, 4, 'wind', []);
    expect(boostedLv1.totalMultiplier).toBeCloseTo(1.55, 4);

    state.grid[4][5].building = { id: 's3', type: 'substation', level: 3, builtAtHour: 0, condition: 100 };
    const boostedLv3 = getTileSynergies(state.grid, 4, 4, 'wind', []);
    expect(boostedLv3.totalMultiplier).toBeCloseTo(1.71, 4);
  });

  it('grants +25% research bonus to Research Lab adjacent to City', () => {
    const state = createInitialState();
    const syn = getTileSynergies(state.grid, 6, 7, 'research_lab', []);
    expect(syn.totalMultiplier).toBeCloseTo(1.25, 4);
  });
});

describe('Automatic Battery & Regional Grid Backup', () => {
  it('automatically charges on surplus and discharges on night deficit without manual toggles', () => {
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

  it('doubles regional emergency backup cap from 15 MW to 30 MW when hv_interconnect is researched', () => {
    const state = createInitialState();
    state.grid[9][7].building = null; // 0 MW own generation
    const baseTick = simulateTick(state, 0.2);
    expect(baseTick.lastTickStats.importCapMW).toBe(15);
    expect(baseTick.lastTickStats.importedMW).toBeGreaterThan(0);

    const hvTick = simulateTick({ ...state, unlockedTechIds: ['hv_interconnect'] }, 0.2);
    expect(hvTick.lastTickStats.importCapMW).toBe(30);
  });
});

describe('Plant Level Research (Nv.1 -> Nv.3), Build-on-Top Replacement & Clear Tech Tree', () => {
  it('builds new plants at researched level while keeping previously built plants at their original level', () => {
    const state = createInitialState();
    state.cash = 5000;
    state.hourOfDay = 12.5;

    // Starter solar at (7,9) was built at Nv. 1
    expect(state.grid[9][7].building?.level).toBe(1);
    const mBefore = computeGridMetrics(state);

    // Unlock solar_lv2: existing solar stays Nv. 1 (exact same output!), new builds target Nv. 2
    state.unlockedTechIds = ['solar_lv2'];
    expect(getResearchedBuildingLevel('solar', state.unlockedTechIds)).toBe(2);
    expect(state.grid[9][7].building?.level).toBe(1);
    const mAfterUnlockOnly = computeGridMetrics(state);
    expect(mAfterUnlockOnly.solarMW).toBeCloseTo(mBefore.solarMW, 4);

    // Checking build on empty tile (6, 9) -> targets Nv. 2 at scaled cost
    const checkEmpty = canBuildOnTile(state, 6, 9, 'solar');
    expect(checkEmpty.ok).toBe(true);
    expect(checkEmpty.targetLevel).toBe(2);
    expect(checkEmpty.buildCost).toBe(getBuildCostForLevel('solar', 2));
    expect(checkEmpty.isReplace).toBe(false);
  });

  it('supports replacing an occupied tile (refunding 45% salvage) and rejects identical type+level replacement', () => {
    const state = createInitialState();
    state.cash = 3000;

    // (7,9) currently has Solar Nv. 1 -> building Solar Nv. 1 on top is rejected
    const sameCheck = canBuildOnTile(state, 7, 9, 'solar');
    expect(sameCheck.ok).toBe(false);

    // Building Wind Nv. 1 on top of Solar Nv. 1 is allowed as a replacement!
    const windReplace = canBuildOnTile(state, 7, 9, 'wind');
    expect(windReplace.ok).toBe(true);
    expect(windReplace.isReplace).toBe(true);
    expect(windReplace.refund).toBe(getDemolishRefund('solar', 1));
    expect(windReplace.netCost).toBe(getBuildCostForLevel('wind', 1) - getDemolishRefund('solar', 1));

    // Unlocking solar_lv2 allows replacing old Solar Nv. 1 on (7,9) with Solar Nv. 2!
    state.unlockedTechIds = ['solar_lv2'];
    const upgradeReplace = canBuildOnTile(state, 7, 9, 'solar');
    expect(upgradeReplace.ok).toBe(true);
    expect(upgradeReplace.isReplace).toBe(true);
    expect(upgradeReplace.targetLevel).toBe(2);
  });

  it('unlocks Geothermal and Fusion via the 4-branch convergence tree and supports Fusion Nv.1 -> Nv.3', () => {
    const state = createInitialState();
    state.cash = 50000;

    // Fusion is locked initially
    expect(canBuildOnTile(state, 6, 9, 'fusion').ok).toBe(false);
    expect(canStartResearch(state, 'fusion_lv1').ok).toBe(false);

    // Unlock Branch 1 (perovskite -> floating_solar -> geo_lv1) and Branch 2 (aero_blades -> solid_state -> hv_inverters)
    state.unlockedTechIds = [
      'perovskite',
      'floating_solar',
      'geo_lv1',
      'aero_blades',
      'solid_state',
      'hv_inverters',
    ];
    expect(canBuildOnTile(state, 6, 9, 'geothermal').ok).toBe(true);
    expect(canStartResearch(state, 'fusion_lv1').ok).toBe(true);

    // Complete fusion_lv1 -> can now build Fusion Reactor Nv. 1!
    state.unlockedTechIds.push('fusion_lv1');
    const fusionLv1Check = canBuildOnTile(state, 6, 9, 'fusion');
    expect(fusionLv1Check.ok).toBe(true);
    expect(fusionLv1Check.targetLevel).toBe(1);

    // Unlock fusion_lv2 & fusion_lv3 -> new Fusion Reactors build at Nv. 3!
    state.unlockedTechIds.push('fusion_lv2', 'fusion_lv3');
    const fusionLv3Check = canBuildOnTile(state, 6, 9, 'fusion');
    expect(fusionLv3Check.ok).toBe(true);
    expect(fusionLv3Check.targetLevel).toBe(3);
  });

  it('has zero mutually-exclusive blockers and advances active research using labs (which consume grid MW)', () => {
    const state = createInitialState();
    state.cash = 5000;
    // Both solar_lv2 and wind_lv2 can be researched freely without blocking each other
    expect(canStartResearch(state, 'solar_lv2').ok).toBe(true);
    expect(canStartResearch(state, 'wind_lv2').ok).toBe(true);

    // Lv. 3 requires Lv. 2 first
    expect(canStartResearch(state, 'solar_lv3').ok).toBe(false);

    state.grid[7][6].building = { id: 'lab-1', type: 'research_lab', level: 1, builtAtHour: 0, condition: 100 };
    state.activeResearchId = 'solar_lv2';
    state.researchPaid = ['solar_lv2'];

    const metrics = computeGridMetrics(state);
    expect(metrics.labDemandMW).toBeCloseTo(6, 2);

    const done = simulateTick(state, 5.0);
    expect(done.unlockedTechIds).toContain('solar_lv2');
    expect(done.activeResearchId).toBeNull();
  });
});

describe('Smooth Weather, Fair Crises, Tight Economy & Auto-Repair Bots', () => {
  it('blends weather transitions smoothly over 2 hours so generation never cliffs in one frame', () => {
    const startBlend = getBlendedWeather({
      weather: 'storm',
      prevWeather: 'clear',
      weatherTransition: 0,
    });
    const midBlend = getBlendedWeather({
      weather: 'storm',
      prevWeather: 'clear',
      weatherTransition: 0.5,
    });
    const endBlend = getBlendedWeather({
      weather: 'storm',
      prevWeather: 'clear',
      weatherTransition: 1,
    });

    expect(startBlend.solarMult).toBeCloseTo(1.0, 3);
    expect(midBlend.solarMult).toBeCloseTo((1.0 + 0.45) / 2, 3);
    expect(endBlend.solarMult).toBeCloseTo(0.45, 3);
  });

  it('grows city demand continuously with no upper cap and expands city footprint dynamically', () => {
    const d1 = getBaseCityDemandMW(1, 4, 3, 1, 'challenge', 1);
    const d10 = getBaseCityDemandMW(10, 14, 5, 10, 'challenge', 1);
    const d18 = getBaseCityDemandMW(18, 22, 6, 25, 'challenge', 1);
    expect(d10).toBeGreaterThan(d1 * 4);
    expect(d18).toBeGreaterThan(d10 * 3);

    const state = createInitialState();
    state.grid[7][6].building = { id: 'blocker', type: 'solar', level: 1, builtAtHour: 0, condition: 100 };
    const before = countUrbanTiles(state.grid);
    const expanded = expandCityFootprint(state.grid, 2);
    const after = countUrbanTiles(expanded.grid);
    expect(expanded.expandedCity).toBe(true);
    expect(after.cityTiles).toBe(before.cityTiles + 1);
  });

  it('ramps crises smoothly from warning (0%) into active phase and auto-repairs with auto_repair_bots', () => {
    const state = createInitialState();
    state.activeCrisis = {
      id: 'wf-1',
      kind: 'wildfire',
      title: 'Humo de Incendio Forestal',
      description: 'Ceniza reduce captación solar',
      prepTip: 'Refuerza con eólica',
      phase: 'warning',
      warningHoursLeft: 0.4,
      hoursLeft: 8,
      durationHours: 8,
      solarMult: 0.72,
    };

    expect(getCrisisIntensity(state.activeCrisis)).toBe(0);
    const active = simulateTick(state, 0.5);
    expect(active.activeCrisis?.phase).toBe('active');
    expect(getCrisisIntensity(active.activeCrisis)).toBeLessThan(0.5); // gentle ramp-in!

    // Damage starter solar and verify auto_repair_bots heals it
    active.grid[9][7].building!.condition = 60;
    active.unlockedTechIds = ['auto_repair_bots'];
    const healed = simulateTick(active, 1.5);
    expect(healed.grid[9][7].building!.condition).toBeGreaterThan(90);
  });

  it('applies carbon tax, debt interest, rationing/overdrive, and round-trips v5 saves cleanly', () => {
    const state = createInitialState();
    state.grid[9][7].building = null;
    state.grid[9][5].building = { id: 'g1', type: 'gas', level: 1, builtAtHour: 0, condition: 100 };
    state.loanDebt = 2500;
    const after = simulateTick(state, 1.0);
    expect(after.lastTickStats.gasMW).toBeCloseTo(27.6, 1);
    expect(after.lastTickStats.carbonTaxPerHour).toBeGreaterThan(0);
    expect(after.lastTickStats.loanInterestPerHour).toBeGreaterThan(0);

    const normalPeak = getTimeDemandMultiplier(19.8, false);
    const shavedPeak = getTimeDemandMultiplier(19.8, true);
    expect(shavedPeak).toBeLessThan(normalPeak);

    const middayPrice = getSpotPricePerMWh(13, 1.0, 'challenge');
    const eveningPrice = getSpotPricePerMWh(19.5, 1.0, 'challenge');
    expect(eveningPrice).toBeGreaterThan(middayPrice * 2);

    // Floating solar tech check
    state.grid[7][11].owned = true;
    state.grid[7][11].terrain = 'river';
    expect(canBuildOnTile(state, 11, 7, 'solar').ok).toBe(false);
    state.unlockedTechIds.push('floating_solar');
    expect(canBuildOnTile(state, 11, 7, 'solar').ok).toBe(true);

    // Level 2 output & upkeep + v5 save round-trip
    const s2 = createInitialState();
    s2.hourOfDay = 12.5;
    const m1 = computeGridMetrics(s2);
    s2.grid[9][7].building = { id: 'starter-solar-1', type: 'solar', level: 2, builtAtHour: 0, condition: 100 };
    const m2 = computeGridMetrics(s2);
    expect(m2.solarMW / m1.solarMW).toBeCloseTo(getLevelOutputMult(2), 2);
    expect(m2.upkeepPerHour).toBeGreaterThan(getLevelUpkeep('solar', 1));

    s2.cash = 3456;
    s2.parcelsBought = 2;
    const loaded = parseSavedState(serializeState(s2));
    expect(loaded).not.toBeNull();
    expect(loaded?.version).toBe(5);
    expect(loaded?.cash).toBe(3456);
    expect(loaded?.parcelsBought).toBe(2);
    expect(loaded?.grid.length).toBe(16);

    const doomed = simulateTick({ ...s2, trust: 2, rationingEnabled: true }, 1.0);
    expect(doomed.trust).toBe(0);
    expect(doomed.gameOver).toBe(true);
  });
});
