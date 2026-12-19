import {
  BUILDINGS,
  WEATHER_LIST,
  WEATHERS,
  getLevelOutputMult,
  getLevelUpkeep,
} from '../data/buildings';
import { createContract, generateInitialContracts } from '../data/contracts';
import { DIFFICULTY_META, pickGridCrisis } from '../data/crises';
import { pickDecisionEvent } from '../data/events';
import { generateMap } from '../data/mapGenerator';
import { createInitialMissions } from '../data/missions';
import {
  BuildingType,
  Difficulty,
  GameState,
  GRID_SIZE,
  NotificationItem,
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
  const eveningPeak = 0.48 * Math.exp(-Math.pow((hourOfDay - 19.8) / 2.6, 2));
  const isEveningPeak = hourOfDay >= 18 && hourOfDay <= 22.5;
  const shavedEvening = hasDemandResponse && isEveningPeak ? eveningPeak * 0.7 : eveningPeak;
  return 0.65 + morning + midday + shavedEvening;
}

export function getSpotPricePerMWh(
  hourOfDay: number,
  weather: WeatherType,
  hasSmartPricing: boolean,
  buffPriceMult = 1
): number {
  let base = 14;
  if (hourOfDay >= 11 && hourOfDay <= 15.5) base = 9.5;
  else if (hourOfDay >= 18 && hourOfDay <= 22.5) base = 25;
  else if (hourOfDay >= 6 && hourOfDay < 11) base = 15.5;

  const weatherMult = WEATHERS[weather].priceMult;
  return base * weatherMult * (hasSmartPricing ? 1.2 : 1) * buffPriceMult;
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
 * Steep escalating base demand driven by actual city footprint, city level, daily growth & difficulty.
 */
export function getBaseCityDemandMW(
  cityLevel: number,
  cityTiles = 4,
  industrialTiles = 2,
  day = 1,
  difficulty: Difficulty = 'challenge'
): number {
  const footprint = cityTiles * 3.2 + industrialTiles * 2.8;
  const levelCurve = Math.pow(Math.max(0, cityLevel - 1), 1.5) * 11;
  const organicGrowth = 1 + Math.min(0.85, (Math.max(1, day) - 1) * 0.055);
  const diffMult = DIFFICULTY_META[difficulty].demandMult;
  return (6 + footprint + levelCurve) * organicGrowth * diffMult;
}

export function computeCityXPToNext(cityLevel: number): number {
  return 65 + (cityLevel - 1) * 45;
}

/**
 * Guaranteed dynamic city expansion: finds an empty plains tile orthogonally adjacent
 * to the existing city (fallback: closest empty plains tile to center), turning it into 'city'.
 * At levels 4 and 7, also converts an outer plains tile into 'industrial'.
 */
export function expandCityFootprint(
  grid: Tile[][],
  newCityLevel: number
): { grid: Tile[][]; expandedCity: boolean; expandedIndustrial: boolean } {
  const candidatesAdj: { x: number; y: number; dist: number }[] = [];
  const candidatesAny: { x: number; y: number; dist: number }[] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (tile.terrain !== 'plains' || tile.building) continue;
      const dist = Math.hypot(x - 4.5, y - 4.5);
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

  if (newCityLevel === 4 || newCityLevel === 7) {
    const indCandidates = candidatesAny
      .filter((c) => !cityPick || c.x !== cityPick.x || c.y !== cityPick.y)
      .sort((a, b) => b.dist - a.dist); // outer edge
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
  const buffWindMult = state.activeBuffs.reduce((m, b) => m * (b.windMult ?? 1), 1);
  const crisisSolarMult = state.activeCrisis?.solarMult ?? 1;
  const crisisWindMult = state.activeCrisis?.windMult ?? 1;
  const crisisGenMult = state.activeCrisis?.genMult ?? 1;
  const crisisUpkeepMult = state.activeCrisis?.upkeepMult ?? 1;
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

      let tileUpkeep = getLevelUpkeep(b.type, b.level) * crisisUpkeepMult * overdriveUpkeepMult;
      if (hasPredictive) tileUpkeep *= 0.75;
      upkeepPerHour += tileUpkeep;

      const genBoost = crisisGenMult * overdriveMult;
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
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * genBoost;
        hydroMW += outMW;
      } else if (b.type === 'geothermal') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * genBoost;
        geoMW += outMW;
      } else if (b.type === 'fusion') {
        outMW = def.baseOutputMW * levelMult * syn.totalMultiplier * genBoost;
        fusionMW += outMW;
      } else if (b.type === 'battery') {
        const cap = def.baseStorageMWh * levelMult * syn.totalMultiplier;
        const flow = def.maxFlowMW * levelMult * (hasHVInverters ? 1.5 : 1);
        batteryCapacityMWh += cap;
        maxChargeMW += flow;
        maxDischargeMW += flow;
      } else if (b.type === 'research_lab') {
        rpPerHour += def.baseRPPerHour * levelMult * syn.totalMultiplier;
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

function pickNextWeather(current: WeatherType): WeatherType {
  const pool = WEATHER_LIST.filter((w) => w !== current);
  const weights: Record<WeatherType, number> = {
    clear: 2.6,
    windy: 2.4,
    cloudy: 2.2,
    heatwave: 1.8,
    storm: 1.6,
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
  grid[6][4].building = {
    id: 'starter-solar-1',
    type: 'solar',
    level: 1,
    builtAtHour: 0,
  };

  const { cityTiles, industrialTiles } = countUrbanTiles(grid);
  const initialDemand =
    getBaseCityDemandMW(1, cityTiles, industrialTiles, 1, difficulty) *
    getTimeDemandMultiplier(8.0);

  const emptyStats: TickStats = {
    demandMW: initialDemand,
    contractDemandMW: 0,
    generationMW: 10,
    solarMW: 10,
    windMW: 0,
    gasMW: 0,
    hydroMW: 0,
    geoMW: 0,
    fusionMW: 0,
    importedMW: 0,
    exportedMW: 0,
    batteryDeltaMW: 0,
    deliveredMW: 10,
    netMW: 10 - initialDemand,
    revenuePerHour: 155,
    exportRevPerHour: 0,
    importCostPerHour: 0,
    carbonTaxPerHour: 0,
    upkeepPerHour: 4,
    subsidyPerHour: 31,
    loanRepayPerHour: 0,
    netCashflowPerHour: 182,
    spotPrice: 15.5,
    cleanRatio: 1,
    rpPerHour: 0,
    maxChargeMW: 0,
    maxDischargeMW: 0,
  };

  const state: GameState = {
    version: 3,
    difficulty,
    grid,
    cash: 2400,
    loanDebt: 0,
    researchPoints: 5,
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
        supplyMW: 10,
        batterySoC: 0,
        cash: 2400,
        netCashflow: 180,
        spotPrice: 15.5,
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
    },
    pendingNotifications: [],
    pendingBlackoutEvent: false,
  };

  const m = computeGridMetrics(state);
  state.batteryCapacityMWh = m.batteryCapacityMWh;
  state.lastTickStats = {
    ...emptyStats,
    demandMW: initialDemand,
    generationMW: m.generationMW,
    solarMW: m.solarMW,
    windMW: m.windMW,
    gasMW: m.gasMW,
    hydroMW: m.hydroMW,
    geoMW: m.geoMW,
    fusionMW: m.fusionMW,
    deliveredMW: Math.min(initialDemand, m.generationMW),
    netMW: m.generationMW - initialDemand,
    upkeepPerHour: m.upkeepPerHour,
    rpPerHour: m.rpPerHour,
    spotPrice: getSpotPricePerMWh(state.hourOfDay, state.weather, false),
  };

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

export function simulateTick(prev: GameState, dtHours: number): GameState {
  if (dtHours <= 0 || prev.gameOver) return prev;

  const pendingNotifications: Omit<NotificationItem, 'id' | 'timestamp'>[] = [];
  let pendingBlackoutEvent = false;
  const diffMeta = DIFFICULTY_META[prev.difficulty];

  const next: GameState = {
    ...prev,
    stats: { ...prev.stats },
    missions: prev.missions.map((m) => ({ ...m })),
    contracts: prev.contracts.map((c) => ({ ...c })),
    activeBuffs: prev.activeBuffs
      .map((b) => ({ ...b, hoursLeft: b.hoursLeft - dtHours }))
      .filter((b) => b.hoursLeft > 0),
    activeCrisis: prev.activeCrisis ? { ...prev.activeCrisis } : null,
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

  // Active Crisis countdown & resolution
  if (next.activeCrisis) {
    next.activeCrisis.hoursLeft -= dtHours;
    if (next.activeCrisis.hoursLeft <= 0) {
      const finished = next.activeCrisis;
      next.activeCrisis = null;
      next.stats.crisesSurvived += 1;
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
  } else if (next.totalHours >= 14 && !next.activeEvent) {
    next.crisisCooldownHours -= dtHours;
    if (next.crisisCooldownHours <= 0) {
      const crisis = pickGridCrisis(next.cityLevel, next.difficulty);
      next.activeCrisis = crisis;
      pendingBlackoutEvent = true; // triggers warning audio cue
      pendingNotifications.push({
        title: `¡CRISIS: ${crisis.title}!`,
        message: crisis.description,
        tone: 'danger',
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

  const buffDemandMult = next.activeBuffs.reduce((m, b) => m * (b.demandMult ?? 1), 1);
  const buffExtraMW = next.activeBuffs.reduce((s, b) => s + (b.extraDemandMW ?? 0), 0);
  const buffPriceMult = next.activeBuffs.reduce((m, b) => m * (b.priceMult ?? 1), 1);
  const crisisDemandMult = next.activeCrisis?.demandMult ?? 1;

  const activeContract = next.contracts.find((c) => c.status === 'active');
  const contractDemandMW = activeContract ? activeContract.extraDemandMW : 0;

  let rawDemandMW =
    getBaseCityDemandMW(next.cityLevel, cityTiles, industrialTiles, next.day, next.difficulty) *
      getTimeDemandMultiplier(next.hourOfDay, hasDemandResponse) *
      weatherMeta.demandMult *
      buffDemandMult *
      crisisDemandMult +
    contractDemandMW +
    buffExtraMW;

  // Drastic Countermeasure: Rationing cuts demand by 30% at a trust & revenue cost!
  if (next.rationingEnabled) {
    rawDemandMW *= 0.7;
    next.trust = Math.max(0, next.trust - 4.5 * dtHours);
  }

  const demandMW = rawDemandMW;
  if (demandMW > next.stats.peakDemandMW) {
    next.stats.peakDemandMW = demandMW;
  }

  const spotPrice = getSpotPricePerMWh(next.hourOfDay, next.weather, hasSmartPricing, buffPriceMult);
  const netMW = metrics.generationMW - demandMW;

  // Battery charge / discharge physics
  let batteryDeltaMW = 0;
  let dischargedMW = 0;
  let exportedMW = 0;
  let importedMW = 0;

  const isLowPriceWindow = spotPrice <= 14;
  const isPeakPriceWindow = spotPrice >= 21;

  if (netMW > 0) {
    const shouldArbitrageSell =
      next.batteryMode === 'arbitrage' &&
      isPeakPriceWindow &&
      next.batteryChargeMWh > 0 &&
      metrics.maxDischargeMW > 0;

    if (shouldArbitrageSell) {
      const availMW = next.batteryChargeMWh / dtHours;
      const sellMW = Math.min(metrics.maxDischargeMW * 0.65, availMW);
      next.batteryChargeMWh -= sellMW * dtHours;
      batteryDeltaMW = -sellMW;
      exportedMW = netMW + sellMW;
    } else if (next.batteryCapacityMWh > 0) {
      const roomMWh = next.batteryCapacityMWh - next.batteryChargeMWh;
      const maxAllowedMW = roomMWh / dtHours;
      const chargeRateMW = Math.min(netMW, metrics.maxChargeMW, maxAllowedMW);
      next.batteryChargeMWh += chargeRateMW * dtHours;
      batteryDeltaMW = chargeRateMW;
      exportedMW = Math.max(0, netMW - chargeRateMW);
    } else {
      exportedMW = netMW;
    }
  } else if (netMW < 0) {
    const deficitMW = -netMW;
    const canArbitrageHold =
      next.batteryMode === 'arbitrage' && isLowPriceWindow && next.stability > 78;

    if (next.batteryChargeMWh > 0 && !canArbitrageHold) {
      const availableMW = next.batteryChargeMWh / dtHours;
      dischargedMW = Math.min(deficitMW, metrics.maxDischargeMW, availableMW);
      next.batteryChargeMWh -= dischargedMW * dtHours;
      batteryDeltaMW = -dischargedMW;
    }

    const remainingDeficit = deficitMW - dischargedMW;
    // Capped External Grid Interconnect ($42/MWh, cap 18 MW or crisis importCapMW)
    const interconnectCap = next.activeCrisis?.importCapMW ?? 18;
    if (remainingDeficit > 0.1 && next.autoImportEnabled && interconnectCap > 0 && next.cash > 15) {
      const importRate = 42;
      const maxAffordableMW = next.cash / (importRate * dtHours);
      importedMW = Math.min(remainingDeficit, interconnectCap, maxAffordableMW);
    }
  }

  next.batteryChargeMWh = Math.max(0, Math.min(next.batteryCapacityMWh, next.batteryChargeMWh));

  const deliveredMW = Math.min(demandMW, metrics.generationMW + dischargedMW + importedMW);
  const coverage = demandMW > 0 ? deliveredMW / demandMW : 1;

  // Grid stability dynamics
  if (coverage >= 0.995) {
    next.stability = Math.min(100, next.stability + 11 * dtHours);
    if (next.stability >= 95 && !next.rationingEnabled && !next.activeCrisis) {
      next.trust = Math.min(100, next.trust + 1.8 * dtHours);
    }
  } else {
    const deficitRatio = 1 - coverage;
    next.stability = Math.max(0, next.stability - deficitRatio * 58 * dtHours);
  }

  // Blackout penalty (hurts Trust + Cash + flags active crisis)
  if (next.stability <= 0) {
    const isGraceDay = next.day === 1;
    const fine = isGraceDay ? 150 : diffMeta.blackoutFine;
    const trustLoss = isGraceDay ? Math.round(diffMeta.blackoutTrustLoss * 0.5) : diffMeta.blackoutTrustLoss;
    next.stability = isGraceDay ? 55 : 42;
    next.cash = Math.max(0, next.cash - fine);
    next.trust = Math.max(0, next.trust - trustLoss);
    next.stats.blackouts += 1;
    if (next.activeCrisis) {
      next.activeCrisis.hadBlackoutDuringCrisis = true;
    }
    pendingBlackoutEvent = true;
    pendingNotifications.push({
      title: '¡Apagón en la Red!',
      message: `-$${fine} y -${trustLoss}% Confianza. Activa Racionamiento u Overdrive si urge.`,
      tone: 'danger',
    });
  }

  // Economics
  const rationingRevMult = next.rationingEnabled ? 0.55 : 1;
  const revenuePerHour = deliveredMW * spotPrice * rationingRevMult;
  const exportRevPerHour = exportedMW * spotPrice * 0.4;
  const importCostPerHour = importedMW * 42;
  const carbonTaxPerHour = metrics.gasMW * 4.0;
  const totalSupplyMW = metrics.generationMW + importedMW;
  const cleanRatio = totalSupplyMW > 0 ? metrics.cleanWeightedSum / totalSupplyMW : 1;
  const subsidyPerHour =
    cleanRatio >= 0.85
      ? revenuePerHour * 0.2 * cleanRatio * (hasCarbonCredits ? 1.25 : 1)
      : 0;

  let loanRepayPerHour = 0;
  if (next.loanDebt > 0) {
    loanRepayPerHour = Math.min(18, next.loanDebt / dtHours);
    next.loanDebt = Math.max(0, next.loanDebt - loanRepayPerHour * dtHours);
  }

  const netCashflowPerHour =
    revenuePerHour +
    exportRevPerHour +
    subsidyPerHour -
    metrics.upkeepPerHour -
    importCostPerHour -
    carbonTaxPerHour -
    loanRepayPerHour;

  next.cash = Math.max(0, next.cash + netCashflowPerHour * dtHours);

  next.stats.totalRevenue += (revenuePerHour + exportRevPerHour) * dtHours;
  next.stats.totalSubsidies += subsidyPerHour * dtHours;
  next.stats.totalUpkeep += (metrics.upkeepPerHour + importCostPerHour) * dtHours;
  next.stats.totalCarbonTax += carbonTaxPerHour * dtHours;

  // Research Points
  next.researchPoints += metrics.rpPerHour * dtHours;

  // City progression + GUARANTEED dynamic urban expansion on every level-up!
  if (next.stability >= 82 && next.cityLevel < 10) {
    next.cityXP += (next.stability >= 94 ? 11 : 6.5) * dtHours;
    if (next.cityXP >= next.cityXPToNext) {
      next.cityXP -= next.cityXPToNext;
      next.cityLevel += 1;
      next.cityXPToNext = computeCityXPToNext(next.cityLevel);
      const levelBonus = 400 + next.cityLevel * 180;
      next.cash += levelBonus;

      const expanded = expandCityFootprint(next.grid, next.cityLevel);
      next.grid = expanded.grid;
      if (expanded.expandedCity) next.stats.cityTilesCount += 1;

      const expText = expanded.expandedIndustrial
        ? ' ¡Nuevos distritos urbano e industrial — la demanda sube!'
        : expanded.expandedCity
        ? ' ¡Nuevo distrito urbano construido — la demanda sube!'
        : '';

      pendingNotifications.push({
        title: `¡Expansión: Ciudad Nv. ${next.cityLevel}!`,
        message: `Bono: +$${levelBonus}.${expText}`,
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

  // Check Game Over (Trust collapsed to 0%)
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
  } else if (!next.victoryAchieved && next.cityLevel >= 8 && next.trust >= 75) {
    next.victoryAchieved = true;
    next.speed = 0;
    pendingNotifications.push({
      title: '¡Metrópoli Sostenible Alcanzada!',
      message: 'Ciudad Nivel 8 con alta confianza. Puedes continuar en modo infinito.',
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
    batteryDeltaMW,
    deliveredMW,
    netMW,
    revenuePerHour,
    exportRevPerHour,
    importCostPerHour,
    carbonTaxPerHour,
    upkeepPerHour: metrics.upkeepPerHour,
    subsidyPerHour,
    loanRepayPerHour,
    netCashflowPerHour,
    spotPrice,
    cleanRatio,
    rpPerHour: metrics.rpPerHour,
    maxChargeMW: metrics.maxChargeMW,
    maxDischargeMW: metrics.maxDischargeMW,
  };

  evaluateMissions(next);
  next.pendingBlackoutEvent = pendingBlackoutEvent;

  return next;
}
