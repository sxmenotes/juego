import {
  BUILDINGS,
  WEATHERS,
  getBuildCostForLevel,
  getDemolishRefund,
  getLevelOutputMult,
  getLevelUpkeep,
  getParcelPurchaseCost,
  getResearchedBuildingLevel,
} from '../data/buildings';
import { createContract, generateInitialContracts } from '../data/contracts';
import { DIFFICULTY_META, pickGridCrisis } from '../data/crises';
import { pickDecisionEvent } from '../data/events';
import { generateMap } from '../data/mapGenerator';
import { createInitialMissions } from '../data/missions';
import { TECH_MAP } from '../data/techTree';
import {
  ActiveCrisis,
  BuildingType,
  Difficulty,
  GameState,
  GRID_CENTER,
  GRID_SIZE,
  NotificationItem,
  PARCEL_SIZE,
  TickStats,
  Tile,
  WeatherMeta,
  WeatherType,
} from '../types/game';
import { getNeighbors, getTileSynergies } from './synergies';

export function getSolarCurve(hourOfDay: number): number {
  if (hourOfDay <= 6 || hourOfDay >= 19) return 0;
  return Math.max(0, Math.sin(((hourOfDay - 6) / 13) * Math.PI));
}

export function getWindGustFactor(totalHours: number): number {
  // Smooth, predictable gentle breeze wave (0.86..1.08) so generation never jerks randomly
  return 0.94 + 0.09 * Math.sin(totalHours * 0.35) + 0.05 * Math.cos(totalHours * 0.16);
}

export function getTimeDemandMultiplier(hourOfDay: number, hasDemandResponse = false): number {
  const morning = 0.22 * Math.exp(-Math.pow((hourOfDay - 9.5) / 2.8, 2));
  const midday = 0.24 * Math.exp(-Math.pow((hourOfDay - 14.2) / 3.4, 2));
  const eveningPeak = 0.45 * Math.exp(-Math.pow((hourOfDay - 19.8) / 2.6, 2));
  const isEveningPeak = hourOfDay >= 18 && hourOfDay <= 22.5;
  const shavedEvening = hasDemandResponse && isEveningPeak ? eveningPeak * 0.72 : eveningPeak;
  return 0.68 + morning + midday + shavedEvening;
}

export function getBlendedWeather(state: Pick<GameState, 'weather' | 'prevWeather' | 'weatherTransition'>): {
  solarMult: number;
  windMult: number;
  demandMult: number;
  priceMult: number;
} {
  const cur: WeatherMeta = WEATHERS[state.weather];
  const prev: WeatherMeta = WEATHERS[state.prevWeather ?? state.weather];
  const t = Math.max(0, Math.min(1, state.weatherTransition ?? 1));
  return {
    solarMult: prev.solarMult + (cur.solarMult - prev.solarMult) * t,
    windMult: prev.windMult + (cur.windMult - prev.windMult) * t,
    demandMult: prev.demandMult + (cur.demandMult - prev.demandMult) * t,
    priceMult: prev.priceMult + (cur.priceMult - prev.priceMult) * t,
  };
}

/**
 * Tight, challenging electricity tariffs ($4.4 valley, $6.4 base, $10.8 evening peak)
 * so cash never snowballs into effortless tens of thousands!
 */
export function getSpotPricePerMWh(
  hourOfDay: number,
  priceWeatherMult: number,
  difficulty: Difficulty = 'challenge',
  buffPriceMult = 1
): number {
  let base = 5.1;
  if (hourOfDay >= 11 && hourOfDay <= 15.5) base = 3.5;
  else if (hourOfDay >= 18 && hourOfDay <= 22.5) base = 8.9;
  else if (hourOfDay >= 6 && hourOfDay < 11) base = 5.7;

  const diffMult = DIFFICULTY_META[difficulty].priceMult;
  return base * priceWeatherMult * diffMult * buffPriceMult;
}

export function getCrisisIntensity(crisis: ActiveCrisis | null): number {
  if (!crisis || crisis.phase !== 'active') return 0;
  const elapsed = Math.max(0, crisis.durationHours - crisis.hoursLeft);
  const progress = crisis.durationHours > 0 ? elapsed / crisis.durationHours : 1;
  // Gentle 30% ramp-in and 20% ramp-out so nothing slams instantly
  if (progress < 0.3) return Math.max(0.1, progress / 0.3);
  if (progress > 0.8) return Math.max(0.15, (1 - progress) / 0.2);
  return 1;
}

function lerpFactor(targetMult: number | undefined, intensity: number): number {
  if (targetMult === undefined) return 1;
  return 1 + (targetMult - 1) * intensity;
}

export function countUrbanTiles(grid: Tile[][]): { cityTiles: number; industrialTiles: number } {
  let cityTiles = 0;
  let industrialTiles = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = grid[y][x].terrain;
      if (t === 'city') cityTiles++;
      else if (t === 'industrial') industrialTiles++;
    }
  }
  return { cityTiles, industrialTiles };
}

/**
 * Unbounded continuously growing city demand:
 * - Scales smoothly with cityLevel, districts, and unbounded daily organic growth.
 */
export function getBaseCityDemandMW(
  cityLevel: number,
  cityTiles = 4,
  industrialTiles = 3,
  day = 1,
  difficulty: Difficulty = 'challenge',
  demandGrowthMult = 1
): number {
  const footprint = cityTiles * 2.6 + industrialTiles * 2.0;
  const levelCurve = Math.pow(Math.max(0, cityLevel - 1), 1.42) * 10.5;
  const organicGrowth = Math.pow(1.05, Math.max(0, day - 1)); // unbounded daily growth
  const diffMult = DIFFICULTY_META[difficulty].demandMult;
  return (5 + footprint + levelCurve) * organicGrowth * demandGrowthMult * diffMult;
}

export function computeCityXPToNext(cityLevel: number): number {
  return Math.round(65 + (cityLevel - 1) * 45);
}

export function expandCityFootprint(
  grid: Tile[][],
  newCityLevel: number
): { grid: Tile[][]; expandedCity: boolean; expandedIndustrial: boolean } {
  const { cityTiles } = countUrbanTiles(grid);
  if (cityTiles >= 22) {
    return { grid, expandedCity: false, expandedIndustrial: false };
  }

  const candidatesAdj: { x: number; y: number; dist: number }[] = [];
  const candidatesAny: { x: number; y: number; dist: number }[] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.terrain !== 'plains' || tile.building || !tile.owned) continue;
      const dist = Math.hypot(x - GRID_CENTER, y - GRID_CENTER);
      candidatesAny.push({ x, y, dist });
      const neighbors = getNeighbors(grid, x, y);
      if (neighbors.some((n) => n.terrain === 'city')) {
        candidatesAdj.push({ x, y, dist });
      }
    }
  }

  candidatesAdj.sort((a, b) => a.dist - b.dist);
  candidatesAny.sort((a, b) => a.dist - b.dist);

  let nextGrid = grid;
  let expandedCity = false;
  let expandedIndustrial = false;

  const cityPick = candidatesAdj[0] ?? candidatesAny[0];
  if (cityPick) {
    nextGrid = nextGrid.map((row, ry) =>
      ry === cityPick.y
        ? row.map((t, rx) => (rx === cityPick.x ? { ...t, terrain: 'city' as const } : t))
        : row
    );
    expandedCity = true;
  }

  if (newCityLevel === 4 || newCityLevel === 7 || newCityLevel === 10) {
    const indCandidates = candidatesAny
      .filter((c) => !cityPick || c.x !== cityPick.x || c.y !== cityPick.y)
      .sort((a, b) => b.dist - a.dist);
    const indPick = indCandidates[0];
    if (indPick) {
      nextGrid = nextGrid.map((row, ry) =>
        ry === indPick.y
          ? row.map((t, rx) => (rx === indPick.x ? { ...t, terrain: 'industrial' as const } : t))
          : row
      );
      expandedIndustrial = true;
    }
  }

  return { grid: nextGrid, expandedCity, expandedIndustrial };
}

export function getConditionEfficiency(condition = 100): number {
  if (condition >= 85) return 1;
  return Math.max(0.4, 0.4 + (condition / 85) * 0.6);
}

export function computeGridMetrics(state: GameState): {
  generationMW: number;
  solarMW: number;
  windMW: number;
  gasMW: number;
  hydroMW: number;
  geoMW: number;
  fusionMW: number;
  labDemandMW: number;
  batteryCapacityMWh: number;
  maxChargeMW: number;
  maxDischargeMW: number;
  upkeepPerHour: number;
  rpPerHour: number;
  cleanWeightedSum: number;
} {
  const blendedW = getBlendedWeather(state);
  const diffMeta = DIFFICULTY_META[state.difficulty];
  const intensity = getCrisisIntensity(state.activeCrisis);

  const buffWindMult = state.activeBuffs.reduce((m, b) => m * (b.windMult ?? 1), 1);
  const crisisSolarMult = lerpFactor(state.activeCrisis?.solarMult, intensity);
  const crisisWindMult = lerpFactor(state.activeCrisis?.windMult, intensity);
  const crisisHydroMult = lerpFactor(state.activeCrisis?.hydroMult, intensity);
  const crisisGenMult = lerpFactor(state.activeCrisis?.genMult, intensity);
  const crisisUpkeepMult = lerpFactor(state.activeCrisis?.upkeepMult, intensity);
  const hasPerovskite = state.unlockedTechIds.includes('perovskite');
  const hasAeroBlades = state.unlockedTechIds.includes('aero_blades');
  const hasSolidState = state.unlockedTechIds.includes('solid_state');
  const hasHVInverters = state.unlockedTechIds.includes('hv_inverters');
  const hasPredMaint = state.unlockedTechIds.includes('predictive_maint');
  const hasOverdriveCoolant = state.unlockedTechIds.includes('overdrive_coolant');

  const overdriveMult = state.overdriveHoursLeft > 0 ? 1.35 : 1;
  const overdriveUpkeepMult =
    state.overdriveHoursLeft > 0 ? (hasOverdriveCoolant ? 1.35 : 2.0) : 1;
  const maintUpkeepMult = hasPredMaint ? 0.82 : 1;

  const solarFactor =
    getSolarCurve(state.hourOfDay) *
    blendedW.solarMult *
    crisisSolarMult *
    (hasPerovskite ? 1.15 : 1);
  const windFactor =
    getWindGustFactor(state.totalHours) *
    blendedW.windMult *
    buffWindMult *
    crisisWindMult *
    (hasAeroBlades ? 1.15 : 1);

  let solarMW = 0;
  let windMW = 0;
  let gasMW = 0;
  let hydroMW = 0;
  let geoMW = 0;
  let fusionMW = 0;
  let labDemandMW = 0;
  let batteryCapacityMWh = 0;
  let maxChargeMW = 0;
  let maxDischargeMW = 0;
  let upkeepPerHour = 0;
  let rpPerHour = 0;
  let cleanWeightedSum = 0;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = state.grid[y][x];
      const b = tile.building;
      if (!b) continue;

      const def = BUILDINGS[b.type];
      // IMPORTANT: uses `b.level` (the fixed level at which this specific unit was built!)
      const levelMult = getLevelOutputMult(b.level);
      const syn = getTileSynergies(state.grid, x, y, b.type, state.unlockedTechIds);
      const condEff = getConditionEfficiency(b.condition ?? 100);

      const tileUpkeep =
        getLevelUpkeep(b.type, b.level) *
        diffMeta.upkeepMult *
        crisisUpkeepMult *
        overdriveUpkeepMult *
        maintUpkeepMult;
      upkeepPerHour += tileUpkeep;

      const genBoost = crisisGenMult * overdriveMult * condEff;
      let outMW = 0;
      if (b.type === 'solar') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * solarFactor * genBoost;
        solarMW += outMW;
      } else if (b.type === 'wind') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * windFactor * genBoost;
        windMW += outMW;
      } else if (b.type === 'gas') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * genBoost;
        gasMW += outMW;
      } else if (b.type === 'hydro') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * crisisHydroMult * genBoost;
        hydroMW += outMW;
      } else if (b.type === 'geothermal') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * genBoost;
        geoMW += outMW;
      } else if (b.type === 'fusion') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * genBoost;
        fusionMW += outMW;
      } else if (b.type === 'battery') {
        const cap =
          def.baseStorageMWh *
          levelMult *
          syn.totalMultiplier *
          condEff *
          (hasSolidState ? 1.25 : 1);
        const flow = def.maxFlowMW * levelMult * condEff * (hasHVInverters ? 1.35 : 1);
        batteryCapacityMWh += cap;
        maxChargeMW += flow;
        maxDischargeMW += flow;
      } else if (b.type === 'research_lab') {
        rpPerHour += def.baseRPPerHour * levelMult * syn.totalMultiplier * condEff;
        labDemandMW += (def.powerDrawMW ?? 6) * levelMult;
      }

      if (outMW > 0) {
        cleanWeightedSum += outMW * def.cleanScore;
      }
    }
  }

  const generationMW = solarMW + windMW + gasMW + hydroMW + geoMW + fusionMW;
  return {
    generationMW,
    solarMW,
    windMW,
    gasMW,
    hydroMW,
    geoMW,
    fusionMW,
    labDemandMW,
    batteryCapacityMWh,
    maxChargeMW,
    maxDischargeMW,
    upkeepPerHour,
    rpPerHour,
    cleanWeightedSum,
  };
}

/**
 * Validates building on (x, y) — including BUILD-ON-TOP REPLACEMENT!
 * If (x, y) already has a building, building on top destroys the old building (crediting 45% salvage)
 * and places the new building at its currently researched level!
 */
export function canBuildOnTile(
  state: GameState,
  x: number,
  y: number,
  type: BuildingType
): {
  ok: boolean;
  reason?: string;
  targetLevel: 1 | 2 | 3;
  buildCost: number;
  refund: number;
  netCost: number;
  isReplace: boolean;
} {
  const targetLevel = getResearchedBuildingLevel(type, state.unlockedTechIds);
  const buildCost = getBuildCostForLevel(type, targetLevel);

  const tile = state.grid[y]?.[x];
  if (!tile) {
    return { ok: false, reason: 'Fuera del mapa', targetLevel, buildCost, refund: 0, netCost: buildCost, isReplace: false };
  }
  if (!tile.owned) {
    return {
      ok: false,
      reason: 'Parcela sin comprar (clic para expandir)',
      targetLevel,
      buildCost,
      refund: 0,
      netCost: buildCost,
      isReplace: false,
    };
  }

  const def = BUILDINGS[type];
  if (def.requiredTechId && !state.unlockedTechIds.includes(def.requiredTechId)) {
    return {
      ok: false,
      reason: 'Requiere desbloquear en I+D',
      targetLevel,
      buildCost,
      refund: 0,
      netCost: buildCost,
      isReplace: false,
    };
  }

  const isFloatingSolarAllowed =
    type === 'solar' &&
    tile.terrain === 'river' &&
    state.unlockedTechIds.includes('floating_solar');

  if (!def.allowedTerrains.includes(tile.terrain) && !isFloatingSolarAllowed) {
    return {
      ok: false,
      reason: type === 'hydro' ? 'Solo en Río' : 'Terreno no apto',
      targetLevel,
      buildCost,
      refund: 0,
      netCost: buildCost,
      isReplace: false,
    };
  }

  const existing = tile.building;
  if (existing && existing.type === type && existing.level === targetLevel) {
    return {
      ok: false,
      reason: `Ya es ${def.shortName} Nv. ${targetLevel}`,
      targetLevel,
      buildCost,
      refund: 0,
      netCost: buildCost,
      isReplace: false,
    };
  }

  const refund = existing ? getDemolishRefund(existing.type, existing.level) : 0;
  const netCost = buildCost - refund;
  const isReplace = Boolean(existing);

  if (state.cash < netCost) {
    return {
      ok: false,
      reason: isReplace ? `Faltan $${netCost} netos` : 'Fondos insuficientes',
      targetLevel,
      buildCost,
      refund,
      netCost,
      isReplace,
    };
  }

  return { ok: true, targetLevel, buildCost, refund, netCost, isReplace };
}

export function canBuyParcel(
  state: GameState,
  px: number,
  py: number
): { ok: boolean; cost: number; reason?: string } {
  const cost = getParcelPurchaseCost(state.parcelsBought);
  const maxParcel = Math.floor(GRID_SIZE / PARCEL_SIZE) - 1;
  if (px < 0 || py < 0 || px > maxParcel || py > maxParcel) {
    return { ok: false, cost, reason: 'Parcela inválida' };
  }
  const sampleTile = state.grid[py * PARCEL_SIZE]?.[px * PARCEL_SIZE];
  if (!sampleTile) return { ok: false, cost, reason: 'Fuera del mapa' };
  if (sampleTile.owned) return { ok: false, cost, reason: 'Ya te pertenece' };

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const adjacentOwned = dirs.some(([dx, dy]) => {
    const nx = (px + dx) * PARCEL_SIZE;
    const ny = (py + dy) * PARCEL_SIZE;
    return Boolean(state.grid[ny]?.[nx]?.owned);
  });
  if (!adjacentOwned) return { ok: false, cost, reason: 'Compra primero una parcela adyacente' };
  if (state.cash < cost) return { ok: false, cost, reason: `Necesitas $${cost}` };
  return { ok: true, cost };
}

export function canStartResearch(
  state: GameState,
  techId: string
): { ok: boolean; reason?: string; needsCash: boolean } {
  const node = TECH_MAP[techId];
  if (!node) return { ok: false, reason: 'Tecnología desconocida', needsCash: false };
  if (state.unlockedTechIds.includes(techId)) {
    return { ok: false, reason: 'Ya investigada', needsCash: false };
  }
  if (node.requires && node.requires.some((req) => !state.unlockedTechIds.includes(req))) {
    const missingNames = node.requires
      .filter((r) => !state.unlockedTechIds.includes(r))
      .map((r) => TECH_MAP[r]?.name ?? r)
      .join(' + ');
    return { ok: false, reason: `Requiere: ${missingNames}`, needsCash: false };
  }
  const alreadyPaid = state.researchPaid.includes(techId);
  if (!alreadyPaid && state.cash < node.costCash) {
    return { ok: false, reason: `Necesitas $${node.costCash}`, needsCash: true };
  }
  return { ok: true, needsCash: !alreadyPaid };
}

/**
 * Structured, non-erratic weather selector:
 * Never chains two severe weathers ('storm' or 'heatwave') back-to-back!
 */
function pickNextWeather(current: WeatherType): WeatherType {
  const isSevere = current === 'storm' || current === 'heatwave';
  const pool: WeatherType[] = isSevere
    ? ['clear', 'windy', 'cloudy']
    : (['clear', 'windy', 'cloudy', 'heatwave', 'storm'] as WeatherType[]).filter(
        (w) => w !== current
      );

  const weights: Record<WeatherType, number> = {
    clear: 3.0,
    windy: 2.6,
    cloudy: 2.2,
    heatwave: 1.3,
    storm: 1.2,
  };
  const total = pool.reduce((s, w) => s + weights[w], 0);
  let r = Math.random() * total;
  for (const w of pool) {
    r -= weights[w];
    if (r <= 0) return w;
  }
  return pool[0];
}

export function createInitialState(difficulty: Difficulty = 'challenge'): GameState {
  const grid = generateMap();
  grid[9][7].building = {
    id: 'starter-solar-1',
    type: 'solar',
    level: 1,
    builtAtHour: 0,
    condition: 100,
  };

  const { cityTiles, industrialTiles } = countUrbanTiles(grid);
  const initialDemand =
    getBaseCityDemandMW(1, cityTiles, industrialTiles, 1, difficulty, 1) *
    getTimeDemandMultiplier(8.0);
  const initialSpot = getSpotPricePerMWh(8.0, 1.0, difficulty);

  const emptyStats: TickStats = {
    demandMW: initialDemand,
    cityDemandMW: initialDemand,
    labDemandMW: 0,
    contractDemandMW: 0,
    generationMW: 9,
    solarMW: 9,
    windMW: 0,
    gasMW: 0,
    hydroMW: 0,
    geoMW: 0,
    fusionMW: 0,
    importedMW: 0,
    exportedMW: 0,
    curtailedMW: 0,
    batteryDeltaMW: 0,
    batteryStatus: 'Sin baterías (construye para cubrir la noche)',
    importStatus: 'Automático · respalda hasta 15 MW si falta energía',
    importCapMW: 15,
    importPrice: 28,
    deliveredMW: 9,
    netMW: 9 - initialDemand,
    revenuePerHour: 60,
    exportRevPerHour: 0,
    importCostPerHour: 0,
    carbonTaxPerHour: 0,
    upkeepPerHour: 9,
    cityGridFeePerHour: 0,
    subsidyPerHour: 9,
    loanRepayPerHour: 0,
    loanInterestPerHour: 0,
    netCashflowPerHour: 60,
    spotPrice: initialSpot,
    cleanRatio: 1,
    rpPerHour: 0,
    researchRatePerHour: 0,
    autoRepairedCount: 0,
    maxChargeMW: 0,
    maxDischargeMW: 0,
  };

  const state: GameState = {
    version: 5,
    difficulty,
    grid,
    cash: 2100,
    loanDebt: 0,
    researchPoints: 0,
    activeResearchId: null,
    researchProgress: {},
    researchPaid: [],
    parcelsBought: 0,
    totalHours: 0,
    day: 1,
    hourOfDay: 8.0,
    speed: 0,
    weather: 'clear',
    prevWeather: 'clear',
    weatherTransition: 1,
    nextWeather: 'windy',
    nextWeather2: 'cloudy',
    weatherHoursLeft: 12,
    cityLevel: 1,
    cityXP: 0,
    cityXPToNext: computeCityXPToNext(1),
    demandGrowthMult: 1,
    stability: 100,
    trust: 100,
    rationingEnabled: false,
    overdriveHoursLeft: 0,
    overdriveCooldownHours: 0,
    activeCrisis: null,
    crisisCooldownHours: 36, // First crisis warning won't start until Day 2.5+
    gameOver: false,
    victoryAchieved: false,
    victoryDismissed: false,
    batteryChargeMWh: 0,
    batteryCapacityMWh: 0,
    lastTickStats: emptyStats,
    unlockedTechIds: [],
    contracts: generateInitialContracts(1),
    missions: createInitialMissions(),
    activeBuffs: [],
    activeEvent: null,
    eventCooldownHours: 28,
    telemetry: [
      {
        totalHour: 0,
        demandMW: Math.round(initialDemand * 10) / 10,
        supplyMW: 9,
        batterySoC: 0,
        cash: 2100,
        netCashflow: 0,
        spotPrice: Math.round(initialSpot * 10) / 10,
      },
    ],
    lastTelemetryHour: 0,
    stats: {
      totalRevenue: 0,
      totalUpkeep: 0,
      totalSubsidies: 0,
      totalCarbonTax: 0,
      blackouts: 0,
      buildingsBuilt: 1,
      buildingsReplaced: 0,
      contractsCompleted: 0,
      eventsResolved: 0,
      peakDemandMW: initialDemand,
      crisesSurvived: 0,
      cityTilesCount: cityTiles,
      buildingsDamaged: 0,
    },
    pendingNotifications: [],
    pendingBlackoutEvent: false,
  };

  const preview = simulateTick(state, 0.0001);
  state.batteryCapacityMWh = preview.batteryCapacityMWh;
  state.lastTickStats = preview.lastTickStats;

  return state;
}

export function evaluateMissions(state: GameState): void {
  let hasGen = false;
  let hasBattery = false;
  let hasSynergy = false;
  let hasLab = false;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const b = state.grid[y][x].building;
      if (!b) continue;
      if (
        b.type === 'solar' ||
        b.type === 'wind' ||
        b.type === 'gas' ||
        b.type === 'hydro' ||
        b.type === 'geothermal' ||
        b.type === 'fusion'
      ) {
        hasGen = true;
      }
      if (b.type === 'battery') hasBattery = true;
      if (b.type === 'research_lab') hasLab = true;
      if (b.type === 'substation') {
        const neighbors = getNeighbors(state.grid, x, y);
        if (
          neighbors.some(
            (n) => n.building && n.building.type !== 'substation' && n.building.type !== 'research_lab'
          )
        ) {
          hasSynergy = true;
        }
      }
    }
  }

  for (const m of state.missions) {
    if (m.completed) continue;
    if (m.id === 'first_gen' && hasGen && state.stats.buildingsBuilt >= 2) m.completed = true;
    if (m.id === 'first_battery' && hasBattery) m.completed = true;
    if (m.id === 'first_synergy' && hasSynergy) m.completed = true;
    if (m.id === 'survive_night' && state.day >= 2 && state.stats.blackouts === 0) m.completed = true;
    if (m.id === 'first_tech' && hasLab && state.unlockedTechIds.length >= 1) m.completed = true;
    if (m.id === 'first_contract' && state.stats.contractsCompleted >= 1) m.completed = true;
  }
}

function applyCrisisDamageToGrid(
  grid: Tile[][],
  crisis: ActiveCrisis,
  dtHours: number,
  intensity: number,
  hasShielding: boolean
): { grid: Tile[][]; hitCount: number } {
  if (!crisis.damageRate || intensity <= 0.1) {
    return { grid, hitCount: 0 };
  }
  const dmgMult = hasShielding ? 0.5 : 1;
  let hitCount = 0;
  let clonedGrid: Tile[][] | null = null;

  const ensureClone = () => {
    if (!clonedGrid) {
      clonedGrid = grid.map((row) =>
        row.map((t) => (t.building ? { ...t, building: { ...t.building } } : t))
      );
    }
    return clonedGrid;
  };

  const pTick = crisis.damageRate * intensity * dtHours;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (!tile.building) continue;
      if (crisis.damageTypes && !crisis.damageTypes.includes(tile.building.type)) continue;
      if (crisis.damageTerrains && !crisis.damageTerrains.includes(tile.terrain)) continue;
      if (crisis.area && Math.hypot(x - crisis.area.x, y - crisis.area.y) > crisis.area.r) continue;

      if (Math.random() < pTick) {
        const g = ensureClone();
        const b = g[y][x].building!;
        const loss = (8 + Math.random() * 8) * dmgMult;
        b.condition = Math.max(25, Math.round(((b.condition ?? 100) - loss) * 10) / 10);
        hitCount++;
      }
    }
  }

  return { grid: clonedGrid ?? grid, hitCount };
}

export function simulateTick(prev: GameState, dtHours: number): GameState {
  if (dtHours <= 0 || prev.gameOver) return prev;

  const pendingNotifications: Omit<NotificationItem, 'id' | 'timestamp'>[] = [];
  let pendingBlackoutEvent = false;
  const diffMeta = DIFFICULTY_META[prev.difficulty];
  const hasShielding = prev.unlockedTechIds.includes('surge_shielding');
  const hasHV = prev.unlockedTechIds.includes('hv_interconnect');
  const hasRadar = prev.unlockedTechIds.includes('weather_radar');
  const hasAutoBots = prev.unlockedTechIds.includes('auto_repair_bots');
  const hasPredMaint = prev.unlockedTechIds.includes('predictive_maint');
  const hasCarbonCredits = prev.unlockedTechIds.includes('carbon_credits');
  const hasOverdriveCoolant = prev.unlockedTechIds.includes('overdrive_coolant');
  const hasMicrogrids = prev.unlockedTechIds.includes('smart_microgrids');

  const next: GameState = {
    ...prev,
    stats: { ...prev.stats },
    missions: prev.missions.map((m) => ({ ...m })),
    contracts: prev.contracts.map((c) => ({ ...c })),
    activeBuffs: prev.activeBuffs
      .map((b) => ({ ...b, hoursLeft: b.hoursLeft - dtHours }))
      .filter((b) => b.hoursLeft > 0),
    activeCrisis: prev.activeCrisis ? { ...prev.activeCrisis } : null,
    researchProgress: { ...prev.researchProgress },
    unlockedTechIds: [...prev.unlockedTechIds],
    overdriveHoursLeft: Math.max(0, prev.overdriveHoursLeft - dtHours),
    overdriveCooldownHours: Math.max(0, prev.overdriveCooldownHours - dtHours),
    weatherTransition: Math.min(1, (prev.weatherTransition ?? 1) + dtHours * 0.5),
    telemetry: prev.telemetry,
    pendingNotifications,
    pendingBlackoutEvent: false,
  };

  // Advance clock
  next.totalHours += dtHours;
  const totalHourOfClock = prev.hourOfDay + dtHours;
  if (totalHourOfClock >= 24) {
    next.hourOfDay = totalHourOfClock % 24;
    next.day = prev.day + Math.floor(totalHourOfClock / 24);
  } else {
    next.hourOfDay = totalHourOfClock;
  }

  // Gentle natural wear + Autonomous Repair Bots!
  const overdriveWearMult =
    next.overdriveHoursLeft > 0 ? (hasOverdriveCoolant ? 1.0 : 2.2) : 1.0;
  const wearPerHour =
    0.22 *
    (hasShielding ? 0.5 : 1) *
    (hasPredMaint ? 0.65 : 1) *
    overdriveWearMult;
  let autoRepairedCount = 0;
  let botRepairCostPerHour = 0;

  if (wearPerHour > 0 || hasAutoBots) {
    next.grid = next.grid.map((row) =>
      row.map((t) => {
        if (!t.building) return t;
        let cond = Math.max(45, (t.building.condition ?? 100) - wearPerHour * dtHours);
        if (hasAutoBots && cond < 98) {
          cond = Math.min(100, cond + 25 * dtHours);
          autoRepairedCount++;
          botRepairCostPerHour += 2.5;
        }
        return {
          ...t,
          building: {
            ...t.building,
            condition: cond,
          },
        };
      })
    );
  }

  // Active Crisis lifecycle: long warning -> smooth ramp -> clean resolution
  if (next.activeCrisis) {
    if (next.activeCrisis.phase === 'warning') {
      next.activeCrisis.warningHoursLeft -= dtHours;
      if (next.activeCrisis.warningHoursLeft <= 0) {
        next.activeCrisis.phase = 'active';
        next.activeCrisis.warningHoursLeft = 0;
        pendingBlackoutEvent = true;
        pendingNotifications.push({
          title: `Evento activo: ${next.activeCrisis.title}`,
          message: next.activeCrisis.description,
          tone: 'warning',
        });
      }
    } else {
      const intensity = getCrisisIntensity(next.activeCrisis);
      const dmg = applyCrisisDamageToGrid(next.grid, next.activeCrisis, dtHours, intensity, hasShielding);
      if (dmg.hitCount > 0) {
        next.grid = dmg.grid;
        next.activeCrisis.buildingsDamaged = (next.activeCrisis.buildingsDamaged ?? 0) + dmg.hitCount;
        next.stats.buildingsDamaged += dmg.hitCount;
      }

      next.activeCrisis.hoursLeft -= dtHours;
      if (next.activeCrisis.hoursLeft <= 0) {
        const finished = next.activeCrisis;
        next.activeCrisis = null;
        next.stats.crisesSurvived += 1;

        if (finished.permanentDemandBoost) {
          next.demandGrowthMult *= finished.permanentDemandBoost;
        }

        const rewardCash = !finished.hadBlackoutDuringCrisis ? finished.survivalRewardCash ?? 0 : 0;
        const rewardTrust = !finished.hadBlackoutDuringCrisis ? finished.survivalRewardTrust ?? 5 : 0;
        next.cash += rewardCash;
        next.trust = Math.min(100, next.trust + rewardTrust);
        next.crisisCooldownHours =
          diffMeta.crisisCooldownMin +
          Math.random() * (diffMeta.crisisCooldownMax - diffMeta.crisisCooldownMin);

        pendingNotifications.push({
          title: `Evento superado: ${finished.title}`,
          message: !finished.hadBlackoutDuringCrisis
            ? `¡Sin apagones! +$${rewardCash} y +${rewardTrust}% Confianza.`
            : 'La red ha vuelto a la normalidad.',
          tone: !finished.hadBlackoutDuringCrisis ? 'success' : 'info',
        });
      }
    }
  } else if (next.totalHours >= 36 && !next.activeEvent) {
    next.crisisCooldownHours -= dtHours;
    if (next.crisisCooldownHours <= 0) {
      const crisis = pickGridCrisis(next.cityLevel, next.difficulty, hasRadar);
      next.activeCrisis = crisis;
      pendingNotifications.push({
        title: `Aviso (${Math.ceil(crisis.warningHoursLeft)}h): ${crisis.title}`,
        message: crisis.prepTip,
        tone: 'warning',
      });
    }
  }

  // Smooth weather transitions (2h blend, never stacking severe->severe)
  next.weatherHoursLeft -= dtHours;
  if (next.weatherHoursLeft <= 0) {
    const newWeather = prev.nextWeather;
    next.prevWeather = prev.weather;
    next.weather = newWeather;
    next.weatherTransition = 0;
    next.nextWeather = prev.nextWeather2;
    next.nextWeather2 = pickNextWeather(next.nextWeather);
    next.weatherHoursLeft = 10 + Math.random() * 5;
    const wMeta = WEATHERS[newWeather];
    const mods = [
      `Solar ${Math.round(wMeta.solarMult * 100)}%`,
      `Eólica ${Math.round(wMeta.windMult * 100)}%`,
      `Dem. ${wMeta.demandMult >= 1 ? '+' : ''}${Math.round((wMeta.demandMult - 1) * 100)}%`,
    ].join(' · ');
    pendingNotifications.push({
      title: `Clima: ${wMeta.name}`,
      message: `${mods} · Próx.: ${WEATHERS[next.nextWeather].name}.`,
      tone: newWeather === 'storm' || newWeather === 'heatwave' ? 'warning' : 'info',
    });
  }

  // Compute generation, storage capacity, RP, lab power draw, and upkeep
  const metrics = computeGridMetrics(next);
  next.batteryCapacityMWh = metrics.batteryCapacityMWh;
  if (next.batteryChargeMWh > next.batteryCapacityMWh) {
    next.batteryChargeMWh = next.batteryCapacityMWh;
  }

  const { cityTiles, industrialTiles } = countUrbanTiles(next.grid);
  next.stats.cityTilesCount = cityTiles;

  const blendedW = getBlendedWeather(next);
  const hasDemandResponse = next.unlockedTechIds.includes('demand_response');

  const buffDemandMult = next.activeBuffs.reduce((m, b) => m * (b.demandMult ?? 1), 1);
  const buffExtraMW = next.activeBuffs.reduce((s, b) => s + (b.extraDemandMW ?? 0), 0);
  const buffPriceMult = next.activeBuffs.reduce((m, b) => m * (b.priceMult ?? 1), 1);
  const intensity = getCrisisIntensity(next.activeCrisis);
  const crisisDemandMult = lerpFactor(next.activeCrisis?.demandMult, intensity);

  // Cap combined weather * crisis spike at 1.42x so events never cause sudden impossible walls
  const combinedEnvDemandMult = Math.min(1.42, blendedW.demandMult * crisisDemandMult);

  const activeContract = next.contracts.find((c) => c.status === 'active');
  const contractDemandMW = activeContract ? activeContract.extraDemandMW : 0;

  const cityDemandMW =
    getBaseCityDemandMW(
      next.cityLevel,
      cityTiles,
      industrialTiles,
      next.day,
      next.difficulty,
      next.demandGrowthMult
    ) *
    getTimeDemandMultiplier(next.hourOfDay, hasDemandResponse) *
    combinedEnvDemandMult *
    buffDemandMult;

  let rawDemandMW = cityDemandMW + metrics.labDemandMW + contractDemandMW + buffExtraMW;

  // Emergency Rationing cuts demand by 30%
  if (next.rationingEnabled) {
    rawDemandMW *= 0.7;
    const trustDrain = 3.8 * (hasMicrogrids ? 0.55 : 1);
    next.trust = Math.max(0, next.trust - trustDrain * dtHours);
  }

  const demandMW = rawDemandMW;
  if (demandMW > next.stats.peakDemandMW) {
    next.stats.peakDemandMW = demandMW;
  }

  const spotPrice = getSpotPricePerMWh(
    next.hourOfDay,
    blendedW.priceMult,
    next.difficulty,
    buffPriceMult
  );
  const netMW = metrics.generationMW - demandMW;

  // Regional Interconnect capacity & emergency backup price
  const baseImportCap = hasHV ? 30 : 15;
  const importCapMW =
    next.activeCrisis?.phase === 'active' && next.activeCrisis.importCapMW !== undefined
      ? Math.max(hasShielding ? 10 : 0, next.activeCrisis.importCapMW)
      : baseImportCap;
  const importPrice = 28;

  // Simple, 100% automatic Battery & Regional Grid Dispatch!
  let batteryDeltaMW = 0;
  let dischargedMW = 0;
  let exportedMW = 0;
  let curtailedMW = 0;
  let importedMW = 0;
  let batteryStatus = 'Sin baterías (construye para guardar energía para la noche)';

  if (next.batteryCapacityMWh > 0) {
    if (netMW > 0) {
      const roomMWh = next.batteryCapacityMWh - next.batteryChargeMWh;
      const maxAllowedMW = roomMWh / dtHours;
      const chargeRateMW = Math.min(netMW, metrics.maxChargeMW, maxAllowedMW);
      next.batteryChargeMWh += chargeRateMW * dtHours;
      batteryDeltaMW = chargeRateMW;
      const excess = Math.max(0, netMW - chargeRateMW);
      exportedMW = Math.min(excess, importCapMW);
      curtailedMW = Math.max(0, excess - exportedMW);

      batteryStatus =
        chargeRateMW > 0.3
          ? `Cargando sobrante (+${chargeRateMW.toFixed(0)} MW)`
          : 'Cargadas al 100% (listas para la noche)';
    } else if (netMW < 0) {
      const deficitMW = -netMW;
      if (next.batteryChargeMWh > 0) {
        const availableMW = next.batteryChargeMWh / dtHours;
        dischargedMW = Math.min(deficitMW, metrics.maxDischargeMW, availableMW);
        next.batteryChargeMWh -= dischargedMW * dtHours;
        batteryDeltaMW = -dischargedMW;
        batteryStatus = `Entregando reserva (-${dischargedMW.toFixed(0)} MW)`;
      } else {
        batteryStatus = 'Vacías (0%) · necesitan excedente para recargar';
      }
    } else {
      const pct = Math.round((next.batteryChargeMWh / next.batteryCapacityMWh) * 100);
      batteryStatus = `Estables (${pct}%)`;
    }
  } else if (netMW > 0) {
    exportedMW = Math.min(netMW, importCapMW);
    curtailedMW = Math.max(0, netMW - exportedMW);
  }

  // Automatic Regional Grid Backup
  let importStatus = '';
  if (netMW < 0) {
    const remainingDeficit = Math.max(0, -netMW - dischargedMW);
    if (importCapMW <= 0) {
      importStatus = 'Desconectada temporalmente por Tormenta Solar (0 MW)';
    } else if (remainingDeficit > 0.1 && next.cash > 15) {
      const maxAffordableMW = next.cash / (importPrice * dtHours);
      importedMW = Math.min(remainingDeficit, importCapMW, maxAffordableMW);
      importStatus = `Comprando ${importedMW.toFixed(0)}/${importCapMW} MW de respaldo ($${importPrice}/MWh)`;
    } else if (remainingDeficit > 0.1) {
      importStatus = 'Sin efectivo para comprar respaldo externo';
    } else {
      importStatus = 'En espera · tus baterías cubren toda la demanda';
    }
  } else if (exportedMW > 0.5) {
    importStatus = `Vendiendo ${exportedMW.toFixed(0)} MW sobrantes a la región`;
  } else {
    importStatus = `En espera · respalda hasta ${importCapMW} MW si llega a faltar`;
  }

  next.batteryChargeMWh = Math.max(0, Math.min(next.batteryCapacityMWh, next.batteryChargeMWh));

  const deliveredMW = Math.min(demandMW, metrics.generationMW + dischargedMW + importedMW);
  const coverage = demandMW > 0 ? deliveredMW / demandMW : 1;

  // Smooth, forgiving stability inertia so players have real time to react and build!
  if (coverage >= 0.995) {
    next.stability = Math.min(100, next.stability + 12 * dtHours);
    if (next.stability >= 95 && !next.rationingEnabled && (!next.activeCrisis || next.activeCrisis.phase === 'warning')) {
      next.trust = Math.min(100, next.trust + 1.8 * dtHours);
    }
  } else {
    const deficitRatio = 1 - coverage;
    const dropRate = 34 * (hasMicrogrids ? 0.7 : 1);
    next.stability = Math.max(0, next.stability - deficitRatio * dropRate * dtHours);
  }

  // Blackout penalty
  if (next.stability <= 0) {
    const isGraceDay = next.day === 1;
    const fineBase = isGraceDay ? 140 : diffMeta.blackoutFine;
    const fine = Math.round(fineBase * (hasMicrogrids ? 0.65 : 1));
    const trustLoss = isGraceDay ? 8 : diffMeta.blackoutTrustLoss;
    next.stability = isGraceDay ? 60 : 48;
    next.cash = Math.max(0, next.cash - fine);
    next.trust = Math.max(0, next.trust - trustLoss);
    next.stats.blackouts += 1;
    if (next.activeCrisis && next.activeCrisis.phase === 'active') {
      next.activeCrisis.hadBlackoutDuringCrisis = true;
    }
    pendingBlackoutEvent = true;
    pendingNotifications.push({
      title: '¡Apagón en la Red!',
      message: `-$${fine} y -${trustLoss}% Confianza. Añade generación o baterías.`,
      tone: 'danger',
    });
  }

  // Tight, balanced economics
  const rationingRevMult = next.rationingEnabled ? 0.55 : 1;
  const revenuePerHour = deliveredMW * spotPrice * rationingRevMult;
  const exportShare = hasHV ? 0.52 : 0.38;
  const exportRevPerHour = exportedMW * spotPrice * exportShare;
  const importCostPerHour = importedMW * importPrice;
  const carbonTaxPerHour = metrics.gasMW * 4.5 * (hasCarbonCredits ? 0.7 : 1);
  const cityGridFeePerHour = Math.max(
    0,
    (next.cityLevel - 1) * 18 +
      Math.pow(Math.max(0, next.cityLevel - 1), 1.55) * 9 +
      Math.max(0, deliveredMW - 20) * 0.72
  );
  const totalSupplyMW = metrics.generationMW + importedMW;
  const cleanRatio = totalSupplyMW > 0 ? metrics.cleanWeightedSum / totalSupplyMW : 0;
  const subsidyRate = hasCarbonCredits ? 0.18 : 0.1;
  const subsidyPerHour =
    totalSupplyMW > 0 && cleanRatio >= 0.85 ? revenuePerHour * subsidyRate * cleanRatio : 0;

  let loanInterestPerHour = 0;
  let loanRepayPerHour = 0;
  if (next.loanDebt > 0) {
    loanInterestPerHour = next.loanDebt * 0.0045;
    loanRepayPerHour = Math.min(22, next.loanDebt / dtHours);
    next.loanDebt = Math.max(0, next.loanDebt - loanRepayPerHour * dtHours);
  }

  const totalUpkeepPerHour = metrics.upkeepPerHour + cityGridFeePerHour + botRepairCostPerHour;
  const netCashflowPerHour =
    revenuePerHour +
    exportRevPerHour +
    subsidyPerHour -
    totalUpkeepPerHour -
    importCostPerHour -
    carbonTaxPerHour -
    loanRepayPerHour -
    loanInterestPerHour;

  next.cash = Math.max(0, next.cash + netCashflowPerHour * dtHours);

  next.stats.totalRevenue += (revenuePerHour + exportRevPerHour) * dtHours;
  next.stats.totalSubsidies += subsidyPerHour * dtHours;
  next.stats.totalUpkeep += (totalUpkeepPerHour + importCostPerHour + loanInterestPerHour) * dtHours;
  next.stats.totalCarbonTax += carbonTaxPerHour * dtHours;

  // Time-based Research System
  let researchRatePerHour = 0;
  if (next.activeResearchId) {
    const activeNode = TECH_MAP[next.activeResearchId];
    if (activeNode && !next.unlockedTechIds.includes(activeNode.id)) {
      const baseRate = metrics.rpPerHour + 0.5;
      const maxBankSpend = Math.min(next.researchPoints, 12 * dtHours);
      const addedRP = baseRate * dtHours + maxBankSpend;
      next.researchPoints = Math.max(0, next.researchPoints - maxBankSpend);
      researchRatePerHour = baseRate + (maxBankSpend > 0 ? maxBankSpend / dtHours : 0);

      const cur = (next.researchProgress[activeNode.id] ?? 0) + addedRP;
      if (cur >= activeNode.costRP) {
        next.researchProgress[activeNode.id] = activeNode.costRP;
        next.unlockedTechIds.push(activeNode.id);
        next.activeResearchId = null;
        pendingNotifications.push({
          title: `¡Investigación lista: ${activeNode.name}!`,
          message: activeNode.effectLabel,
          tone: 'success',
        });
      } else {
        next.researchProgress[activeNode.id] = cur;
      }
    } else {
      next.activeResearchId = null;
    }
  } else {
    next.researchPoints += metrics.rpPerHour * 0.5 * dtHours;
  }

  // Smooth, continuous City progression (unbounded!)
  const xpRate =
    next.stability >= 94 && cleanRatio >= 0.85
      ? 11
      : next.stability >= 82
      ? 7.5
      : coverage >= 0.85
      ? 4.5
      : 1.5;
  next.cityXP += xpRate * dtHours;
  if (next.cityXP >= next.cityXPToNext) {
    next.cityXP -= next.cityXPToNext;
    next.cityLevel += 1;
    next.cityXPToNext = computeCityXPToNext(next.cityLevel);
    const levelBonus = 140 + next.cityLevel * 55;
    next.cash += levelBonus;

    const expanded = expandCityFootprint(next.grid, next.cityLevel);
    next.grid = expanded.grid;
    if (expanded.expandedCity) next.stats.cityTilesCount += 1;

    const expText = expanded.expandedIndustrial
      ? ' Nuevos distritos urbano e industrial.'
      : expanded.expandedCity
      ? ' Nuevo distrito urbano conectado.'
      : ' Aumenta la densidad y el consumo eléctrico.';

    pendingNotifications.push({
      title: `Ciudad Nivel ${next.cityLevel}`,
      message: `Bono +$${levelBonus}.${expText}`,
      tone: 'success',
    });
  }

  // Contracts progression
  for (let i = 0; i < next.contracts.length; i++) {
    const c = next.contracts[i];
    if (c.status !== 'active') continue;
    c.elapsedHours += dtHours;
    c.stabilitySum += next.stability;
    c.mwSum += deliveredMW;
    c.ticks += 1;

    if (c.kind === 'zero_carbon' && (metrics.gasMW > 0.2 || importedMW > 0.2)) {
      c.violatedZeroCarbon = true;
    }

    if (c.kind === 'battery_reserve' && c.targetMWh && next.batteryChargeMWh >= c.targetMWh) {
      c.status = 'completed';
      next.cash += c.rewardCash;
      next.researchPoints += c.rewardRP;
      next.trust = Math.min(100, next.trust + 6);
      next.stats.contractsCompleted += 1;
      pendingNotifications.push({
        title: `Contrato Cumplido: ${c.title}`,
        message: `Meta de ${c.targetMWh} MWh alcanzada. +$${c.rewardCash}, +${c.rewardRP} I+D.`,
        tone: 'success',
      });
      next.contracts[i] = createContract(c.difficulty, next.cityLevel);
      continue;
    }

    if (c.elapsedHours >= c.durationHours) {
      const avgStab = c.ticks > 0 ? c.stabilitySum / c.ticks : 0;
      const avgMW = c.ticks > 0 ? c.mwSum / c.ticks : 0;
      const passedStability = avgStab >= c.minStability;
      const passedMW = avgMW >= c.minAvgMW * 0.9;
      const passedClean = c.kind !== 'zero_carbon' || !c.violatedZeroCarbon;
      const passedReserve =
        c.kind !== 'battery_reserve' ||
        (c.targetMWh !== undefined && next.batteryChargeMWh >= c.targetMWh);

      if (passedStability && passedMW && passedClean && passedReserve) {
        c.status = 'completed';
        next.cash += c.rewardCash;
        next.researchPoints += c.rewardRP;
        next.trust = Math.min(100, next.trust + 8);
        next.stats.contractsCompleted += 1;
        pendingNotifications.push({
          title: `Contrato Completado: ${c.title}`,
          message: `Recompensa: +$${c.rewardCash}, +${c.rewardRP} I+D y +8% Confianza.`,
          tone: 'success',
        });
      } else {
        c.status = 'failed';
        next.cash = Math.max(0, next.cash - c.penaltyCash);
        next.trust = Math.max(0, next.trust - 12);
        const failReason = !passedClean
          ? 'Se usó Gas o importación.'
          : !passedReserve
          ? 'No alcanzaste la reserva MWh.'
          : `Estabilidad media ${Math.round(avgStab)}% (req. ${c.minStability}%).`;
        pendingNotifications.push({
          title: `Contrato Fallido: ${c.title}`,
          message: `${failReason} -$${c.penaltyCash} y -12% Confianza.`,
          tone: 'danger',
        });
      }
      next.contracts[i] = createContract(c.difficulty, next.cityLevel);
    }
  }

  // Trigger Decision Events periodically (spaced out calmly from Day 2.5+)
  if (!next.activeEvent && !next.activeCrisis && next.totalHours >= 30) {
    next.eventCooldownHours -= dtHours;
    if (next.eventCooldownHours <= 0) {
      const hasWind =
        metrics.windMW > 0.1 ||
        next.grid.some((row) => row.some((t) => t.building?.type === 'wind'));
      next.activeEvent = pickDecisionEvent(cleanRatio, next.cityLevel, hasWind);
      next.eventCooldownHours = 28 + Math.random() * 12;
      next.speed = 0;
    }
  }

  // Game Over & Victory checks
  if (next.trust <= 0) {
    next.trust = 0;
    next.gameOver = true;
    next.speed = 0;
    pendingBlackoutEvent = true;
    pendingNotifications.push({
      title: '¡Licencia Municipal Revocada!',
      message: 'La Confianza cayó al 0%. Has perdido el control de la red.',
      tone: 'danger',
    });
  } else if (!next.victoryAchieved && next.cityLevel >= 10 && next.trust >= 75) {
    next.victoryAchieved = true;
    next.speed = 0;
    pendingNotifications.push({
      title: '¡Megaciudad Sostenible Alcanzada!',
      message: 'Ciudad Nivel 10 con alta confianza. La demanda seguirá creciendo en Modo Infinito.',
      tone: 'success',
    });
  }

  // Record telemetry
  const wholeHour = Math.floor(next.totalHours);
  if (wholeHour > next.lastTelemetryHour) {
    next.lastTelemetryHour = wholeHour;
    const soc = next.batteryCapacityMWh > 0 ? (next.batteryChargeMWh / next.batteryCapacityMWh) * 100 : 0;
    next.telemetry = [
      ...prev.telemetry.slice(-47),
      {
        totalHour: wholeHour,
        demandMW: Math.round(demandMW * 10) / 10,
        supplyMW: Math.round((metrics.generationMW + dischargedMW + importedMW) * 10) / 10,
        batterySoC: Math.round(soc),
        cash: Math.round(next.cash),
        netCashflow: Math.round(netCashflowPerHour),
        spotPrice: Math.round(spotPrice * 10) / 10,
      },
    ];
  }

  next.lastTickStats = {
    demandMW,
    cityDemandMW,
    labDemandMW: metrics.labDemandMW,
    contractDemandMW,
    generationMW: metrics.generationMW,
    solarMW: metrics.solarMW,
    windMW: metrics.windMW,
    gasMW: metrics.gasMW,
    hydroMW: metrics.hydroMW,
    geoMW: metrics.geoMW,
    fusionMW: metrics.fusionMW,
    importedMW,
    exportedMW,
    curtailedMW,
    batteryDeltaMW,
    batteryStatus,
    importStatus,
    importCapMW,
    importPrice,
    deliveredMW,
    netMW,
    revenuePerHour,
    exportRevPerHour,
    importCostPerHour,
    carbonTaxPerHour,
    upkeepPerHour: totalUpkeepPerHour,
    cityGridFeePerHour,
    subsidyPerHour,
    loanRepayPerHour,
    loanInterestPerHour,
    netCashflowPerHour,
    spotPrice,
    cleanRatio,
    rpPerHour: metrics.rpPerHour,
    researchRatePerHour,
    autoRepairedCount,
    maxChargeMW: metrics.maxChargeMW,
    maxDischargeMW: metrics.maxDischargeMW,
  };

  evaluateMissions(next);
  next.pendingBlackoutEvent = pendingBlackoutEvent;

  return next;
}
