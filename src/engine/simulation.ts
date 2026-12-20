import {
  BUILDINGS,
  WEATHER_LIST,
  WEATHERS,
  getLevelOutputMult,
  getLevelUpkeep,
  getParcelPurchaseCost,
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
  WeatherType,
} from '../types/game';
import { getNeighbors, getTileSynergies } from './synergies';

export function getSolarCurve(hourOfDay: number): number {
  if (hourOfDay <= 6 || hourOfDay >= 19) return 0;
  return Math.max(0, Math.sin(((hourOfDay - 6) / 13) * Math.PI));
}

export function getWindGustFactor(totalHours: number): number {
  return 0.85 + 0.15 * Math.sin(totalHours * 0.42) + 0.08 * Math.cos(totalHours * 0.19);
}

export function getTimeDemandMultiplier(hourOfDay: number, hasDemandResponse = false): number {
  const morning = 0.24 * Math.exp(-Math.pow((hourOfDay - 9.5) / 2.8, 2));
  const midday = 0.26 * Math.exp(-Math.pow((hourOfDay - 14.2) / 3.4, 2));
  const eveningPeak = 0.5 * Math.exp(-Math.pow((hourOfDay - 19.8) / 2.6, 2));
  const isEveningPeak = hourOfDay >= 18 && hourOfDay <= 22.5;
  const shavedEvening = hasDemandResponse && isEveningPeak ? eveningPeak * 0.7 : eveningPeak;
  return 0.65 + morning + midday + shavedEvening;
}

/**
 * Tighter, realistic 24h market curve so money is earned through smart planning, not passively handed out.
 */
export function getSpotPricePerMWh(
  hourOfDay: number,
  weather: WeatherType,
  hasSmartPricing: boolean,
  difficulty: Difficulty = 'challenge',
  buffPriceMult = 1
): number {
  let base = 9.5;
  if (hourOfDay >= 11 && hourOfDay <= 15.5) base = 6.5; // midday solar oversupply
  else if (hourOfDay >= 18 && hourOfDay <= 22.5) base = 18.5; // evening peak
  else if (hourOfDay >= 6 && hourOfDay < 11) base = 10.5;

  const weatherMult = WEATHERS[weather].priceMult;
  const diffMult = DIFFICULTY_META[difficulty].priceMult;
  return base * weatherMult * diffMult * (hasSmartPricing ? 1.18 : 1) * buffPriceMult;
}

export function getCrisisIntensity(crisis: ActiveCrisis | null): number {
  if (!crisis || crisis.phase !== 'active') return 0;
  const elapsed = Math.max(0, crisis.durationHours - crisis.hoursLeft);
  const progress = crisis.durationHours > 0 ? elapsed / crisis.durationHours : 1;
  // Smooth bell-plateau ramp: ramps up over first 20%, peak middle 65%, eases out last 15%
  if (progress < 0.2) return Math.max(0.15, progress / 0.2);
  if (progress > 0.85) return Math.max(0.2, (1 - progress) / 0.15);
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
 * - No upper cap on cityLevel or daily organic growth!
 * - Even after visual city tiles stop spawning, demand keeps compounding smoothly.
 */
export function getBaseCityDemandMW(
  cityLevel: number,
  cityTiles = 4,
  industrialTiles = 3,
  day = 1,
  difficulty: Difficulty = 'challenge',
  demandGrowthMult = 1
): number {
  const footprint = cityTiles * 2.8 + industrialTiles * 2.2;
  const levelCurve = Math.pow(Math.max(0, cityLevel - 1), 1.48) * 11.5;
  const organicGrowth = Math.pow(1.06, Math.max(0, day - 1)); // unbounded daily population/industry growth!
  const diffMult = DIFFICULTY_META[difficulty].demandMult;
  return (5 + footprint + levelCurve) * organicGrowth * demandGrowthMult * diffMult;
}

export function computeCityXPToNext(cityLevel: number): number {
  return Math.round(70 + (cityLevel - 1) * 48);
}

/**
 * Expands the city onto an adjacent empty owned plains tile (up to 22 city tiles so space remains for plants).
 * Demand continues growing infinitely via cityLevel + organicGrowth regardless of visual tiles!
 */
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
  return Math.max(0.35, 0.35 + (condition / 85) * 0.65);
}

export function computeGridMetrics(state: GameState): {
  generationMW: number;
  solarMW: number;
  windMW: number;
  gasMW: number;
  hydroMW: number;
  geoMW: number;
  fusionMW: number;
  batteryCapacityMWh: number;
  maxChargeMW: number;
  maxDischargeMW: number;
  upkeepPerHour: number;
  rpPerHour: number;
  cleanWeightedSum: number;
} {
  const weatherMeta = WEATHERS[state.weather];
  const diffMeta = DIFFICULTY_META[state.difficulty];
  const intensity = getCrisisIntensity(state.activeCrisis);

  const buffWindMult = state.activeBuffs.reduce((m, b) => m * (b.windMult ?? 1), 1);
  const crisisSolarMult = lerpFactor(state.activeCrisis?.solarMult, intensity);
  const crisisWindMult = lerpFactor(state.activeCrisis?.windMult, intensity);
  const crisisHydroMult = lerpFactor(state.activeCrisis?.hydroMult, intensity);
  const crisisGenMult = lerpFactor(state.activeCrisis?.genMult, intensity);
  const crisisUpkeepMult = lerpFactor(state.activeCrisis?.upkeepMult, intensity);
  const overdriveMult = state.overdriveHoursLeft > 0 ? 1.35 : 1;
  const overdriveUpkeepMult = state.overdriveHoursLeft > 0 ? 2.0 : 1;

  const solarFactor = getSolarCurve(state.hourOfDay) * weatherMeta.solarMult * crisisSolarMult;
  const windFactor =
    getWindGustFactor(state.totalHours) * weatherMeta.windMult * buffWindMult * crisisWindMult;
  const hasPredictive = state.unlockedTechIds.includes('predictive_maint');
  const hasHVInverters = state.unlockedTechIds.includes('hv_inverters');

  let solarMW = 0;
  let windMW = 0;
  let gasMW = 0;
  let hydroMW = 0;
  let geoMW = 0;
  let fusionMW = 0;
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
      const levelMult = getLevelOutputMult(b.level);
      const syn = getTileSynergies(state.grid, x, y, b.type, state.unlockedTechIds);
      const condEff = getConditionEfficiency(b.condition ?? 100);

      let tileUpkeep =
        getLevelUpkeep(b.type, b.level) *
        diffMeta.upkeepMult *
        crisisUpkeepMult *
        overdriveUpkeepMult;
      if (hasPredictive) tileUpkeep *= 0.8;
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
        const cap = def.baseStorageMWh * levelMult * syn.totalMultiplier * condEff;
        const flow = def.maxFlowMW * levelMult * (hasHVInverters ? 1.5 : 1) * condEff;
        batteryCapacityMWh += cap;
        maxChargeMW += flow;
        maxDischargeMW += flow;
      } else if (b.type === 'research_lab') {
        rpPerHour += def.baseRPPerHour * levelMult * syn.totalMultiplier * condEff;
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
    batteryCapacityMWh,
    maxChargeMW,
    maxDischargeMW,
    upkeepPerHour,
    rpPerHour,
    cleanWeightedSum,
  };
}

export function canBuildOnTile(
  state: GameState,
  x: number,
  y: number,
  type: BuildingType
): { ok: boolean; reason?: string } {
  const tile = state.grid[y]?.[x];
  if (!tile) return { ok: false, reason: 'Fuera del mapa' };
  if (!tile.owned) return { ok: false, reason: 'Parcela sin comprar (clic para expandir)' };
  if (tile.building) return { ok: false, reason: 'Casilla ocupada' };

  const def = BUILDINGS[type];
  if (def.requiredTechId && !state.unlockedTechIds.includes(def.requiredTechId)) {
    return { ok: false, reason: 'Requiere tecnología I+D' };
  }

  const isFloatingSolarAllowed =
    type === 'solar' &&
    tile.terrain === 'river' &&
    state.unlockedTechIds.includes('floating_solar');

  if (!def.allowedTerrains.includes(tile.terrain) && !isFloatingSolarAllowed) {
    if (type === 'hydro') return { ok: false, reason: 'Solo en Río' };
    return { ok: false, reason: 'Terreno no apto' };
  }
  if (state.cash < def.cost) {
    return { ok: false, reason: 'Fondos insuficientes' };
  }
  return { ok: true };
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

  // Must be orthogonally adjacent to an already-owned parcel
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
  if (node.exclusiveWith) {
    if (
      state.unlockedTechIds.includes(node.exclusiveWith) ||
      state.researchPaid.includes(node.exclusiveWith) ||
      state.activeResearchId === node.exclusiveWith
    ) {
      const exName = TECH_MAP[node.exclusiveWith]?.name ?? node.exclusiveWith;
      return { ok: false, reason: `Excluyente con ${exName}`, needsCash: false };
    }
  }
  if (node.requires && node.requires.some((req) => !state.unlockedTechIds.includes(req))) {
    return { ok: false, reason: 'Faltan prerrequisitos', needsCash: false };
  }
  const alreadyPaid = state.researchPaid.includes(techId);
  if (!alreadyPaid && state.cash < node.costCash) {
    return { ok: false, reason: `Necesitas $${node.costCash} para iniciar`, needsCash: true };
  }
  return { ok: true, needsCash: !alreadyPaid };
}

function pickNextWeather(current: WeatherType): WeatherType {
  const pool = WEATHER_LIST.filter((w) => w !== current);
  const weights: Record<WeatherType, number> = {
    clear: 2.5,
    windy: 2.4,
    cloudy: 2.2,
    heatwave: 1.8,
    storm: 1.7,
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
  // Starter Solar Array in the foreground (south of the central 2x2 City Core (7,7)-(8,8))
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
  const initialSpot = getSpotPricePerMWh(8.0, 'clear', false, difficulty);

  const emptyStats: TickStats = {
    demandMW: initialDemand,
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
    batteryGridBuyMW: 0,
    batteryStatus: 'Sin baterías construidas',
    importStatus: 'En espera · compra automática si faltan MW ($42/MWh)',
    importCapMW: 18,
    importPrice: 42,
    deliveredMW: 9,
    netMW: 9 - initialDemand,
    revenuePerHour: 95,
    exportRevPerHour: 0,
    importCostPerHour: 0,
    carbonTaxPerHour: 0,
    upkeepPerHour: 7,
    subsidyPerHour: 14,
    loanRepayPerHour: 0,
    loanInterestPerHour: 0,
    netCashflowPerHour: 102,
    spotPrice: initialSpot,
    cleanRatio: 1,
    rpPerHour: 0,
    researchRatePerHour: 0,
    maxChargeMW: 0,
    maxDischargeMW: 0,
  };

  const state: GameState = {
    version: 4,
    difficulty,
    grid,
    cash: 2200,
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
    nextWeather: 'windy',
    nextWeather2: 'heatwave',
    weatherHoursLeft: 10,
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
    crisisCooldownHours: 14,
    gameOver: false,
    victoryAchieved: false,
    victoryDismissed: false,
    batteryChargeMWh: 0,
    batteryCapacityMWh: 0,
    batteryMode: 'auto',
    autoImportEnabled: true,
    lastTickStats: emptyStats,
    unlockedTechIds: [],
    contracts: generateInitialContracts(1),
    missions: createInitialMissions(),
    activeBuffs: [],
    activeEvent: null,
    eventCooldownHours: 18,
    telemetry: [
      {
        totalHour: 0,
        demandMW: Math.round(initialDemand * 10) / 10,
        supplyMW: 9,
        batterySoC: 0,
        cash: 2200,
        netCashflow: 80,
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

  // Compute exact initial lastTickStats via zero-impact simulation preview so paused frame 0 matches live tick 100%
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
  hasShielding: boolean,
  isOnset: boolean
): { grid: Tile[][]; hitCount: number } {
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

  if (isOnset && crisis.onsetDamageCount && crisis.onsetDamageCount > 0) {
    // Earthquake: hit N random buildings immediately on onset
    const builtCoords: { x: number; y: number }[] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (grid[y][x].building) builtCoords.push({ x, y });
      }
    }
    for (let i = builtCoords.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [builtCoords[i], builtCoords[j]] = [builtCoords[j], builtCoords[i]];
    }
    const targets = builtCoords.slice(0, crisis.onsetDamageCount);
    if (targets.length > 0) {
      const g = ensureClone();
      for (const c of targets) {
        const b = g[c.y][c.x].building;
        if (!b) continue;
        const loss = (28 + Math.random() * 18) * dmgMult;
        b.condition = Math.max(20, Math.round(((b.condition ?? 100) - loss) * 10) / 10);
        hitCount++;
      }
    }
    return { grid: clonedGrid ?? grid, hitCount };
  }

  if (crisis.damageRate && intensity > 0.1) {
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
          const loss = (14 + Math.random() * 12) * dmgMult;
          b.condition = Math.max(15, Math.round(((b.condition ?? 100) - loss) * 10) / 10);
          hitCount++;
        }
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
  const hasPredictive = prev.unlockedTechIds.includes('predictive_maint');
  const hasShielding = prev.unlockedTechIds.includes('surge_shielding');
  const hasFirewall = prev.unlockedTechIds.includes('cyber_firewall');
  const hasMicrogrids = prev.unlockedTechIds.includes('smart_microgrids');
  const hasHV = prev.unlockedTechIds.includes('hv_inverters');
  const hasRadar = prev.unlockedTechIds.includes('weather_radar');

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

  // Gentle natural wear on built structures (slower with Predictive AI, faster during Overdrive)
  const wearPerHour = (0.28 * (hasPredictive ? 0.65 : 1)) * (next.overdriveHoursLeft > 0 ? 2.4 : 1);
  if (wearPerHour > 0) {
    next.grid = next.grid.map((row) =>
      row.map((t) =>
        t.building
          ? {
              ...t,
              building: {
                ...t.building,
                condition: Math.max(40, (t.building.condition ?? 100) - wearPerHour * dtHours),
              },
            }
          : t
      )
    );
  }

  // Active Crisis phase management: warning -> active (ramped) -> resolved!
  if (next.activeCrisis) {
    if (next.activeCrisis.phase === 'warning') {
      next.activeCrisis.warningHoursLeft -= dtHours;
      if (next.activeCrisis.warningHoursLeft <= 0) {
        next.activeCrisis.phase = 'active';
        next.activeCrisis.warningHoursLeft = 0;
        pendingBlackoutEvent = true;

        // Apply onset damage (e.g., Earthquake)
        const onset = applyCrisisDamageToGrid(
          next.grid,
          next.activeCrisis,
          dtHours,
          1,
          hasShielding,
          true
        );
        next.grid = onset.grid;
        if (onset.hitCount > 0) {
          next.activeCrisis.buildingsDamaged = (next.activeCrisis.buildingsDamaged ?? 0) + onset.hitCount;
          next.stats.buildingsDamaged += onset.hitCount;
        }

        pendingNotifications.push({
          title: `¡IMPACTO: ${next.activeCrisis.title}!`,
          message:
            onset.hitCount > 0
              ? `¡${onset.hitCount} instalaciones dañadas! Repáralas desde el mapa o Finanzas.`
              : next.activeCrisis.description,
          tone: 'danger',
        });
      }
    } else {
      // Active phase: gradual damage & countdown
      const intensity = getCrisisIntensity(next.activeCrisis);
      const dmg = applyCrisisDamageToGrid(
        next.grid,
        next.activeCrisis,
        dtHours,
        intensity,
        hasShielding,
        false
      );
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
          title: `Crisis superada: ${finished.title}`,
          message: !finished.hadBlackoutDuringCrisis
            ? `¡Sin apagones! +$${rewardCash} y +${rewardTrust}% Confianza.`
            : 'La red se ha estabilizado tras la crisis.',
          tone: !finished.hadBlackoutDuringCrisis ? 'success' : 'info',
        });
      }
    }
  } else if (next.totalHours >= 14 && !next.activeEvent) {
    next.crisisCooldownHours -= dtHours;
    if (next.crisisCooldownHours <= 0) {
      const crisis = pickGridCrisis(next.cityLevel, next.difficulty, hasRadar);
      next.activeCrisis = crisis;
      pendingBlackoutEvent = true;
      pendingNotifications.push({
        title: `⚠️ Aviso (${Math.ceil(crisis.warningHoursLeft)}h): ${crisis.title}`,
        message: crisis.prepTip,
        tone: 'warning',
      });
    }
  }

  // Weather transitions
  next.weatherHoursLeft -= dtHours;
  if (next.weatherHoursLeft <= 0) {
    const newWeather = prev.nextWeather;
    next.weather = newWeather;
    next.nextWeather = prev.nextWeather2;
    next.nextWeather2 = pickNextWeather(next.nextWeather);
    next.weatherHoursLeft = 8 + Math.random() * 6;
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

  // Compute generation, storage capacity, RP, and upkeep
  const metrics = computeGridMetrics(next);
  next.batteryCapacityMWh = metrics.batteryCapacityMWh;
  if (next.batteryChargeMWh > next.batteryCapacityMWh) {
    next.batteryChargeMWh = next.batteryCapacityMWh;
  }

  const { cityTiles, industrialTiles } = countUrbanTiles(next.grid);
  next.stats.cityTilesCount = cityTiles;

  const weatherMeta = WEATHERS[next.weather];
  const hasDemandResponse = next.unlockedTechIds.includes('demand_response');
  const hasSmartPricing = next.unlockedTechIds.includes('smart_pricing');
  const hasCarbonCredits = next.unlockedTechIds.includes('carbon_credits');
  const hasArbitrageTech = next.unlockedTechIds.includes('spot_arbitrage');

  const buffDemandMult = next.activeBuffs.reduce((m, b) => m * (b.demandMult ?? 1), 1);
  const buffExtraMW = next.activeBuffs.reduce((s, b) => s + (b.extraDemandMW ?? 0), 0);
  const buffPriceMult = next.activeBuffs.reduce((m, b) => m * (b.priceMult ?? 1), 1);
  const intensity = getCrisisIntensity(next.activeCrisis);
  const crisisDemandMult = lerpFactor(next.activeCrisis?.demandMult, intensity);

  const activeContract = next.contracts.find((c) => c.status === 'active');
  const contractDemandMW = activeContract ? activeContract.extraDemandMW : 0;

  let rawDemandMW =
    getBaseCityDemandMW(
      next.cityLevel,
      cityTiles,
      industrialTiles,
      next.day,
      next.difficulty,
      next.demandGrowthMult
    ) *
      getTimeDemandMultiplier(next.hourOfDay, hasDemandResponse) *
      weatherMeta.demandMult *
      buffDemandMult *
      crisisDemandMult +
    contractDemandMW +
    buffExtraMW;

  // Drastic Countermeasure: Rationing cuts demand by 30%
  if (next.rationingEnabled) {
    rawDemandMW *= 0.7;
    const trustDrain = hasMicrogrids ? 2.7 : 4.5;
    next.trust = Math.max(0, next.trust - trustDrain * dtHours);
  }

  const demandMW = rawDemandMW;
  if (demandMW > next.stats.peakDemandMW) {
    next.stats.peakDemandMW = demandMW;
  }

  const spotPrice = getSpotPricePerMWh(
    next.hourOfDay,
    next.weather,
    hasSmartPricing,
    next.difficulty,
    buffPriceMult
  );
  const netMW = metrics.generationMW - demandMW;

  // Interconnect cap & price
  const baseImportCap = hasHV ? 30 : 18;
  const importCapMW =
    next.activeCrisis?.phase === 'active' && next.activeCrisis.importCapMW !== undefined
      ? next.activeCrisis.importCapMW
      : baseImportCap;
  const importPrice = 42;

  // Battery dispatch (3 transparent modes: auto, reserve, arbitrage)
  const effectiveBatteryMode =
    next.batteryMode === 'arbitrage' && !hasArbitrageTech ? 'auto' : next.batteryMode;
  const batteriesLockedByCyber =
    Boolean(next.activeCrisis?.phase === 'active' && next.activeCrisis.batteryLock) && !hasFirewall;

  let batteryDeltaMW = 0;
  let batteryGridBuyMW = 0;
  let dischargedMW = 0;
  let exportedMW = 0;
  let curtailedMW = 0;
  let importedMW = 0;
  let batteryStatus = 'Sin baterías construidas';

  const isCheapBuyWindow = spotPrice <= 9.0;
  const isPeakSellWindow = spotPrice >= 15.5;
  const isEmergencyForReserve =
    next.stability < 62 || Boolean(next.activeCrisis?.phase === 'active');

  if (next.batteryCapacityMWh > 0) {
    if (batteriesLockedByCyber) {
      batteryStatus = 'Bloqueadas por Ciberataque SCADA';
    } else if (netMW > 0) {
      if (
        effectiveBatteryMode === 'arbitrage' &&
        isPeakSellWindow &&
        next.batteryChargeMWh > 0 &&
        metrics.maxDischargeMW > 0
      ) {
        const availMW = next.batteryChargeMWh / dtHours;
        const sellMW = Math.min(metrics.maxDischargeMW * 0.7, availMW);
        next.batteryChargeMWh -= sellMW * dtHours;
        batteryDeltaMW = -sellMW;
        exportedMW = netMW + sellMW;
        batteryStatus = `Arbitraje · vendiendo pico (+${sellMW.toFixed(0)} MW a $${spotPrice.toFixed(0)})`;
      } else {
        const roomMWh = next.batteryCapacityMWh - next.batteryChargeMWh;
        const maxAllowedMW = roomMWh / dtHours;
        const chargeRateMW = Math.min(netMW, metrics.maxChargeMW, maxAllowedMW);
        next.batteryChargeMWh += chargeRateMW * dtHours;
        batteryDeltaMW = chargeRateMW;
        const excess = Math.max(0, netMW - chargeRateMW);
        // Only export up to importCapMW; beyond that gets curtailed
        exportedMW = Math.min(excess, importCapMW);
        curtailedMW = Math.max(0, excess - exportedMW);

        if (chargeRateMW > 0.3) {
          batteryStatus = `Cargando excedente (+${chargeRateMW.toFixed(0)} MW)`;
        } else {
          batteryStatus =
            effectiveBatteryMode === 'reserve'
              ? 'Llenas · listas para crisis (100%)'
              : 'Llenas (100%)';
        }
      }
    } else if (netMW < 0) {
      const deficitMW = -netMW;
      const shouldHold =
        (effectiveBatteryMode === 'reserve' && !isEmergencyForReserve) ||
        (effectiveBatteryMode === 'arbitrage' && isCheapBuyWindow && next.stability > 78);

      if (next.batteryChargeMWh > 0 && !shouldHold) {
        const availableMW = next.batteryChargeMWh / dtHours;
        dischargedMW = Math.min(deficitMW, metrics.maxDischargeMW, availableMW);
        next.batteryChargeMWh -= dischargedMW * dtHours;
        batteryDeltaMW = -dischargedMW;
        batteryStatus =
          effectiveBatteryMode === 'reserve'
            ? `Descarga de emergencia (-${dischargedMW.toFixed(0)} MW)`
            : `Cubriendo déficit (-${dischargedMW.toFixed(0)} MW)`;
      } else if (effectiveBatteryMode === 'reserve' && !isEmergencyForReserve) {
        const pct = Math.round((next.batteryChargeMWh / next.batteryCapacityMWh) * 100);
        batteryStatus = `En reserva para crisis (${pct}%)`;
      } else if (effectiveBatteryMode === 'arbitrage' && isCheapBuyWindow) {
        // Arbitrage buys cheap grid power to charge batteries if room exists!
        const roomMWh = next.batteryCapacityMWh - next.batteryChargeMWh;
        const maxRoomMW = roomMWh / dtHours;
        if (maxRoomMW > 0.5 && next.cash > 60 && importCapMW > 0) {
          batteryGridBuyMW = Math.min(metrics.maxChargeMW * 0.5, maxRoomMW, importCapMW * 0.5);
          next.batteryChargeMWh += batteryGridBuyMW * dtHours;
          batteryDeltaMW = batteryGridBuyMW;
          batteryStatus = `Arbitraje · comprando barato (+${batteryGridBuyMW.toFixed(0)} MW)`;
        } else {
          batteryStatus = 'Arbitraje · esperando pico caro';
        }
      } else {
        batteryStatus = 'Descargadas (0%)';
      }
    } else {
      const pct = Math.round((next.batteryChargeMWh / next.batteryCapacityMWh) * 100);
      batteryStatus = `En espera (${pct}%)`;
    }
  } else if (netMW > 0) {
    exportedMW = Math.min(netMW, importCapMW);
    curtailedMW = Math.max(0, netMW - exportedMW);
  }

  // External Grid Interconnect (emergency import)
  let importStatus = '';
  if (netMW < 0) {
    const remainingDeficit = Math.max(0, -netMW - dischargedMW);
    if (!next.autoImportEnabled) {
      importStatus = 'Desactivada · no comprará energía si falta';
    } else if (importCapMW <= 0) {
      importStatus = 'CORTADA por crisis (0 MW disponibles)';
    } else if (remainingDeficit > 0.1 && next.cash > 15) {
      const maxAffordableMW = next.cash / (importPrice * dtHours);
      importedMW = Math.min(remainingDeficit, importCapMW, maxAffordableMW);
      importStatus = `Comprando ${importedMW.toFixed(0)}/${importCapMW} MW de emergencia ($${importPrice}/MWh)`;
    } else if (remainingDeficit > 0.1) {
      importStatus = 'Sin fondos para importar emergencia';
    } else {
      importStatus = `En espera · respaldo listo hasta ${importCapMW} MW`;
    }
  } else {
    if (!next.autoImportEnabled) {
      importStatus = 'Desactivada · sin respaldo externo';
    } else if (importCapMW <= 0) {
      importStatus = 'CORTADA por crisis (0 MW)';
    } else if (exportedMW > 0.5) {
      importStatus = `Exportando ${exportedMW.toFixed(0)} MW sobrantes`;
    } else {
      importStatus = `En espera · solo compra si faltan MW (máx ${importCapMW} MW)`;
    }
  }

  next.batteryChargeMWh = Math.max(0, Math.min(next.batteryCapacityMWh, next.batteryChargeMWh));

  const deliveredMW = Math.min(demandMW, metrics.generationMW + dischargedMW + importedMW);
  const coverage = demandMW > 0 ? deliveredMW / demandMW : 1;

  // Grid stability dynamics
  if (coverage >= 0.995) {
    next.stability = Math.min(100, next.stability + 11 * dtHours);
    if (next.stability >= 95 && !next.rationingEnabled && (!next.activeCrisis || next.activeCrisis.phase === 'warning')) {
      next.trust = Math.min(100, next.trust + (hasMicrogrids ? 2.2 : 1.5) * dtHours);
    }
  } else {
    const deficitRatio = 1 - coverage;
    next.stability = Math.max(0, next.stability - deficitRatio * 60 * dtHours);
  }

  // Blackout penalty
  if (next.stability <= 0) {
    const isGraceDay = next.day === 1;
    const fine = isGraceDay ? 150 : diffMeta.blackoutFine;
    const trustLoss = isGraceDay ? Math.round(diffMeta.blackoutTrustLoss * 0.5) : diffMeta.blackoutTrustLoss;
    next.stability = isGraceDay ? 55 : 42;
    next.cash = Math.max(0, next.cash - fine);
    next.trust = Math.max(0, next.trust - trustLoss);
    next.stats.blackouts += 1;
    if (next.activeCrisis && next.activeCrisis.phase === 'active') {
      next.activeCrisis.hadBlackoutDuringCrisis = true;
    }
    pendingBlackoutEvent = true;
    pendingNotifications.push({
      title: '¡Apagón en la Red!',
      message: `-$${fine} y -${trustLoss}% Confianza. Activa Racionamiento u Overdrive si urge.`,
      tone: 'danger',
    });
  }

  // Economics (tight margins + real loan interest!)
  const rationingRevMult = next.rationingEnabled ? 0.55 : 1;
  const revenuePerHour = deliveredMW * spotPrice * rationingRevMult;
  const exportRevPerHour = exportedMW * spotPrice * 0.35;
  const importCostPerHour = importedMW * importPrice + batteryGridBuyMW * spotPrice;
  const carbonTaxPerHour = metrics.gasMW * 5.0;
  const totalSupplyMW = metrics.generationMW + importedMW;
  const cleanRatio = totalSupplyMW > 0 ? metrics.cleanWeightedSum / totalSupplyMW : 0;
  const subsidyPerHour =
    totalSupplyMW > 0 && cleanRatio >= 0.85
      ? revenuePerHour * 0.15 * cleanRatio * (hasCarbonCredits ? 1.35 : 1)
      : 0;

  // Real debt service: 0.45%/h interest + $22/h principal amortization
  let loanInterestPerHour = 0;
  let loanRepayPerHour = 0;
  if (next.loanDebt > 0) {
    loanInterestPerHour = next.loanDebt * 0.0045;
    loanRepayPerHour = Math.min(22, next.loanDebt / dtHours);
    next.loanDebt = Math.max(0, next.loanDebt - loanRepayPerHour * dtHours);
  }

  const netCashflowPerHour =
    revenuePerHour +
    exportRevPerHour +
    subsidyPerHour -
    metrics.upkeepPerHour -
    importCostPerHour -
    carbonTaxPerHour -
    loanRepayPerHour -
    loanInterestPerHour;

  next.cash = Math.max(0, next.cash + netCashflowPerHour * dtHours);

  next.stats.totalRevenue += (revenuePerHour + exportRevPerHour) * dtHours;
  next.stats.totalSubsidies += subsidyPerHour * dtHours;
  next.stats.totalUpkeep += (metrics.upkeepPerHour + importCostPerHour + loanInterestPerHour) * dtHours;
  next.stats.totalCarbonTax += carbonTaxPerHour * dtHours;

  // Time-based Research System!
  // Research Labs (+ tiny 0.35/h baseline municipal R&D) feed activeResearchId over time.
  // Banked researchPoints (from contracts/events) accelerate active research up to +12 RP/h!
  let researchRatePerHour = 0;
  if (next.activeResearchId) {
    const activeNode = TECH_MAP[next.activeResearchId];
    if (activeNode && !next.unlockedTechIds.includes(activeNode.id)) {
      const baseRate = metrics.rpPerHour + 0.35;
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
          title: `¡I+D Completada: ${activeNode.name}!`,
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
    // No active project selected: labs accumulate slowly into reserve (at 50% efficiency so picking a project matters!)
    next.researchPoints += metrics.rpPerHour * 0.5 * dtHours;
  }

  // UNBOUNDED City progression! (No cityLevel < 10 cap!)
  if (next.stability >= 82) {
    next.cityXP += (next.stability >= 94 ? 10 : 6) * dtHours;
    if (next.cityXP >= next.cityXPToNext) {
      next.cityXP -= next.cityXPToNext;
      next.cityLevel += 1;
      next.cityXPToNext = computeCityXPToNext(next.cityLevel);
      const levelBonus = 300 + next.cityLevel * 120;
      next.cash += levelBonus;

      const expanded = expandCityFootprint(next.grid, next.cityLevel);
      next.grid = expanded.grid;
      if (expanded.expandedCity) next.stats.cityTilesCount += 1;

      const expText = expanded.expandedIndustrial
        ? ' Nuevos distritos urbano e industrial.'
        : expanded.expandedCity
        ? ' Nuevo distrito urbano conectado.'
        : ' Densidad y consumo urbano en aumento.';

      pendingNotifications.push({
        title: `Ciudad Nivel ${next.cityLevel}`,
        message: `Bono +$${levelBonus}.${expText}`,
        tone: 'success',
      });
    }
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
        next.trust = Math.max(0, next.trust - 14);
        const failReason = !passedClean
          ? 'Se usó Gas o importación.'
          : !passedReserve
          ? 'No alcanzaste la reserva MWh.'
          : `Estabilidad media ${Math.round(avgStab)}% (req. ${c.minStability}%).`;
        pendingNotifications.push({
          title: `Contrato Fallido: ${c.title}`,
          message: `${failReason} -$${c.penaltyCash} y -14% Confianza.`,
          tone: 'danger',
        });
      }
      next.contracts[i] = createContract(c.difficulty, next.cityLevel);
    }
  }

  // Trigger executive Decision Events periodically
  if (!next.activeEvent && !next.activeCrisis && next.day >= 2) {
    next.eventCooldownHours -= dtHours;
    if (next.eventCooldownHours <= 0) {
      const hasWind =
        metrics.windMW > 0.1 ||
        next.grid.some((row) => row.some((t) => t.building?.type === 'wind'));
      next.activeEvent = pickDecisionEvent(cleanRatio, next.cityLevel, hasWind);
      next.eventCooldownHours = 22 + Math.random() * 10;
      next.speed = 0;
    }
  }

  // Check Game Over (Trust collapsed to 0%) & Victory (City Lv 10 + 75% Trust)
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
    batteryGridBuyMW,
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
    upkeepPerHour: metrics.upkeepPerHour,
    subsidyPerHour,
    loanRepayPerHour,
    loanInterestPerHour,
    netCashflowPerHour,
    spotPrice,
    cleanRatio,
    rpPerHour: metrics.rpPerHour,
    researchRatePerHour,
    maxChargeMW: metrics.maxChargeMW,
    maxDischargeMW: metrics.maxDischargeMW,
  };

  evaluateMissions(next);
  next.pendingBlackoutEvent = pendingBlackoutEvent;

  return next;
}
