import {
  BuildingDefinition,
  BuildingType,
  LEVEL_BUILD_COST_MULT,
  LEVEL_OUTPUT_MULT,
  LEVEL_UPKEEP_MULT,
  TerrainType,
  WeatherMeta,
  WeatherType,
} from '../types/game';

export const BUILDINGS: Record<BuildingType, BuildingDefinition> = {
  solar: {
    type: 'solar',
    name: 'Parque Solar',
    shortName: 'Solar',
    description: 'Generación limpia de día. Económica para empezar, pero cae a 0 MW de noche.',
    synergyTip: '+20% Subestación · +10% Solar vecino',
    cost: 460,
    upkeepPerHour: 9,
    baseOutputMW: 16,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    accentColor: '#facc15',
    hotkey: '1',
    category: 'generation',
  },
  wind: {
    type: 'wind',
    name: 'Aerogenerador',
    shortName: 'Eólica',
    description: 'Energía limpia día y noche. Rinde +35% en Colinas Altas.',
    synergyTip: '+35% en Colina Alta · +20% Subestación',
    cost: 740,
    upkeepPerHour: 15,
    baseOutputMW: 15,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    accentColor: '#38bdf8',
    hotkey: '2',
    category: 'generation',
  },
  battery: {
    type: 'battery',
    name: 'Banco de Baterías',
    shortName: 'Batería',
    description: 'Guarda automáticamente la energía que sobra de día y la entrega de noche o en picos.',
    synergyTip: '+20% capacidad junto a Subestación',
    cost: 640,
    upkeepPerHour: 11,
    baseOutputMW: 0,
    baseStorageMWh: 55,
    maxFlowMW: 22,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    accentColor: '#10b981',
    hotkey: '3',
    category: 'storage',
  },
  gas: {
    type: 'gas',
    name: 'Turbina de Gas',
    shortName: 'Gas',
    description: 'Potencia firme 24/7 barata de construir, pero gasta mucho combustible y paga carbono.',
    synergyTip: '+15% junto a Zona Industrial · +20% Subestación',
    cost: 420,
    upkeepPerHour: 32,
    baseOutputMW: 24,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 0.15,
    allowedTerrains: ['plains', 'highland'],
    accentColor: '#f97316',
    hotkey: '4',
    category: 'generation',
  },
  hydro: {
    type: 'hydro',
    name: 'Hidroeléctrica',
    shortName: 'Hidro',
    description: 'Potencia limpia y constante las 24h. Solo se construye sobre el Río.',
    synergyTip: 'Requiere Río · +20% junto a Subestación',
    cost: 1450,
    upkeepPerHour: 24,
    baseOutputMW: 28,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['river'],
    accentColor: '#06b6d4',
    hotkey: '5',
    category: 'generation',
  },
  substation: {
    type: 'substation',
    name: 'Subestación',
    shortName: 'Subest.',
    description: 'Potencia a las 4 casillas vecinas (N/S/E/O). A mayor nivel investigado, mayor bono.',
    synergyTip: 'Nv.1 +20% · Nv.2 +28% · Nv.3 +36% a vecinos',
    cost: 900,
    upkeepPerHour: 14,
    baseOutputMW: 0,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    accentColor: '#22d3ee',
    hotkey: '6',
    category: 'support',
  },
  research_lab: {
    type: 'research_lab',
    name: 'Centro de I+D',
    shortName: 'I+D',
    description: 'Genera puntos de investigación por hora, pero consume electricidad de tu red (6 MW).',
    synergyTip: '+25% I+D junto al Centro Urbano · Consume 6 MW',
    cost: 1350,
    upkeepPerHour: 28,
    powerDrawMW: 6,
    baseOutputMW: 0,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 4,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    accentColor: '#a78bfa',
    hotkey: '7',
    category: 'support',
  },
  geothermal: {
    type: 'geothermal',
    name: 'Planta Geotérmica',
    shortName: 'Geotérm.',
    description: 'Energía base continua de gran escala sin depender del sol ni del viento.',
    synergyTip: '+20% junto a Río · +20% junto a Subestación',
    cost: 2900,
    upkeepPerHour: 46,
    baseOutputMW: 48,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 0.95,
    allowedTerrains: ['plains', 'highland'],
    requiredTechId: 'geo_lv1',
    accentColor: '#fb923c',
    hotkey: '8',
    category: 'generation',
  },
  fusion: {
    type: 'fusion',
    name: 'Reactor de Fusión',
    shortName: 'Fusión',
    description: 'Megarreactor definitivo: 185 MW constantes y 100% limpios.',
    synergyTip: '+25% junto a Río · +20% junto a Subestación',
    cost: 12500,
    upkeepPerHour: 165,
    baseOutputMW: 185,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    requiredTechId: 'fusion_lv1',
    accentColor: '#e879f9',
    hotkey: '9',
    category: 'generation',
  },
};

export const BUILDING_ORDER: BuildingType[] = [
  'solar',
  'wind',
  'battery',
  'gas',
  'hydro',
  'substation',
  'research_lab',
  'geothermal',
  'fusion',
];

export const TERRAIN_LABELS: Record<TerrainType, string> = {
  plains: 'Llanura',
  highland: 'Colina Alta',
  river: 'Río',
  city: 'Centro Urbano',
  industrial: 'Zona Industrial',
};

/**
 * Balanced, readable weather modifiers (smoothly interpolated over 2h so there are no sudden cliffs).
 */
export const WEATHERS: Record<WeatherType, WeatherMeta> = {
  clear: {
    id: 'clear',
    name: 'Despejado',
    solarMult: 1.0,
    windMult: 0.95,
    demandMult: 1.0,
    priceMult: 1.0,
    color: '#fbbf24',
  },
  windy: {
    id: 'windy',
    name: 'Ventoso',
    solarMult: 0.92,
    windMult: 1.38,
    demandMult: 1.02,
    priceMult: 1.0,
    color: '#38bdf8',
  },
  cloudy: {
    id: 'cloudy',
    name: 'Nublado',
    solarMult: 0.62,
    windMult: 1.08,
    demandMult: 1.04,
    priceMult: 1.06,
    color: '#94a3b8',
  },
  heatwave: {
    id: 'heatwave',
    name: 'Ola de Calor',
    solarMult: 1.15,
    windMult: 0.78,
    demandMult: 1.22,
    priceMult: 1.18,
    color: '#fb923c',
  },
  storm: {
    id: 'storm',
    name: 'Tormenta',
    solarMult: 0.45,
    windMult: 1.38,
    demandMult: 1.12,
    priceMult: 1.15,
    color: '#818cf8',
  },
};

export const WEATHER_LIST: WeatherType[] = ['clear', 'windy', 'cloudy', 'heatwave', 'storm'];

/**
 * Determines the researched level (1, 2, or 3) at which NEW buildings of `type` will be constructed.
 * Existing buildings on the map ALWAYS keep the level at which they were built!
 */
export function getResearchedBuildingLevel(
  type: BuildingType,
  unlockedTechIds: string[]
): 1 | 2 | 3 {
  const set = new Set(unlockedTechIds);
  if (set.has(`${type}_lv3`) || (type === 'geothermal' && set.has('geo_lv3')) || (type === 'fusion' && set.has('fusion_lv3'))) {
    return 3;
  }
  if (set.has(`${type}_lv2`) || (type === 'geothermal' && set.has('geo_lv2')) || (type === 'fusion' && set.has('fusion_lv2'))) {
    return 2;
  }
  return 1;
}

export function getBuildCostForLevel(type: BuildingType, level: 1 | 2 | 3): number {
  return Math.round((BUILDINGS[type].cost * LEVEL_BUILD_COST_MULT[level]) / 10) * 10;
}

export function getDemolishRefund(type: BuildingType, level: 1 | 2 | 3): number {
  return Math.round(getBuildCostForLevel(type, level) * 0.45);
}

export function getRepairCost(type: BuildingType, level: 1 | 2 | 3, condition: number): number {
  const missing = Math.max(0, 100 - condition);
  if (missing <= 0) return 0;
  const value = getBuildCostForLevel(type, level);
  return Math.max(20, Math.round((value * 0.35 * missing) / 100));
}

export function getLevelOutputMult(level: 1 | 2 | 3): number {
  return LEVEL_OUTPUT_MULT[level];
}

export function getLevelUpkeep(type: BuildingType, level: 1 | 2 | 3): number {
  return Math.round(BUILDINGS[type].upkeepPerHour * LEVEL_UPKEEP_MULT[level] * 10) / 10;
}

export function getSubstationBonusForLevel(level: 1 | 2 | 3): number {
  return level === 1 ? 0.2 : level === 2 ? 0.28 : 0.36;
}

export function getParcelPurchaseCost(parcelsBought: number): number {
  return Math.round((1300 + parcelsBought * 800 + Math.pow(parcelsBought, 1.5) * 250) / 50) * 50;
}
