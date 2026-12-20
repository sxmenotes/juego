import {
  BuildingDefinition,
  BuildingType,
  LEVEL_UPGRADE_COST_MULT,
  LEVEL_UPKEEP_MULT,
  LEVEL_OUTPUT_MULT,
  TerrainType,
  WeatherMeta,
  WeatherType,
} from '../types/game';

export const BUILDINGS: Record<BuildingType, BuildingDefinition> = {
  solar: {
    type: 'solar',
    name: 'Parque Solar',
    shortName: 'Solar',
    description: 'Generación limpia de pico diurno. Económica, pero cae a 0 MW de noche.',
    synergyTip: '+20% Subestación · +10% Solar vecino (Río con Solar Flotante)',
    cost: 480,
    upkeepPerHour: 7,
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
    description: 'Energía limpia 24/7 con rendimiento variable. Brilla en Colinas Altas.',
    synergyTip: '+35% en Colina Alta · +20% Subestación',
    cost: 780,
    upkeepPerHour: 11,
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
    description: 'Almacena excedentes para cubrir la noche, reservar ante crisis o hacer arbitraje.',
    synergyTip: '+20% capacidad junto a Subestación',
    cost: 680,
    upkeepPerHour: 8,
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
    description: 'Respaldo inmediato 24/7, pero su combustible es caro y cobra impuesto al carbono.',
    synergyTip: '+15% junto a Zona Industrial · +20% Subestación',
    cost: 420,
    upkeepPerHour: 24,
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
    description: 'Potencia base muy estable sobre el Río. Sensible a sequías prolongadas.',
    synergyTip: 'Requiere Río · +20% junto a Subestación',
    cost: 1450,
    upkeepPerHour: 16,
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
    description: 'Amplifica en +20% la potencia o capacidad de los 4 vecinos ortogonales.',
    synergyTip: 'Potencia a 4 vecinos (N/S/E/O)',
    cost: 950,
    upkeepPerHour: 10,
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
    description: 'Acelera el proyecto de investigación activo (+3.5 I+D/h). Clave para avanzar en tecnología.',
    synergyTip: '+25% I+D junto al Centro Urbano',
    cost: 1650,
    upkeepPerHour: 26,
    baseOutputMW: 0,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 3.5,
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
    description: 'Generación continua de alta capacidad sin depender del sol ni del viento.',
    synergyTip: '+20% junto a Río · +20% junto a Subestación',
    cost: 2800,
    upkeepPerHour: 30,
    baseOutputMW: 46,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 0.95,
    allowedTerrains: ['plains', 'highland'],
    requiredTechId: 'deep_geo',
    accentColor: '#fb923c',
    hotkey: '8',
    category: 'generation',
  },
  fusion: {
    type: 'fusion',
    name: 'Reactor de Fusión',
    shortName: 'Fusión',
    description: 'Megainfraestructura de 190 MW constantes y 100% limpios para megaciudades.',
    synergyTip: '+25% junto a Río · +20% junto a Subestación',
    cost: 13500,
    upkeepPerHour: 115,
    baseOutputMW: 190,
    baseStorageMWh: 0,
    maxFlowMW: 0,
    baseRPPerHour: 0,
    cleanScore: 1,
    allowedTerrains: ['plains', 'highland'],
    requiredTechId: 'tokamak_fusion',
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
    solarMult: 0.9,
    windMult: 1.45,
    demandMult: 1.02,
    priceMult: 1.0,
    color: '#38bdf8',
  },
  cloudy: {
    id: 'cloudy',
    name: 'Nublado',
    solarMult: 0.45,
    windMult: 1.1,
    demandMult: 1.05,
    priceMult: 1.08,
    color: '#94a3b8',
  },
  heatwave: {
    id: 'heatwave',
    name: 'Ola de Calor',
    solarMult: 1.2,
    windMult: 0.7,
    demandMult: 1.32,
    priceMult: 1.28,
    color: '#fb923c',
  },
  storm: {
    id: 'storm',
    name: 'Tormenta',
    solarMult: 0.25,
    windMult: 1.55,
    demandMult: 1.16,
    priceMult: 1.22,
    color: '#818cf8',
  },
};

export const WEATHER_LIST: WeatherType[] = ['clear', 'windy', 'cloudy', 'heatwave', 'storm'];

export function getUpgradeCost(type: BuildingType, targetLevel: 2 | 3): number {
  return Math.round(BUILDINGS[type].cost * LEVEL_UPGRADE_COST_MULT[targetLevel]);
}

export function getDemolishRefund(type: BuildingType, level: 1 | 2 | 3): number {
  let totalSpent = BUILDINGS[type].cost;
  if (level >= 2) totalSpent += getUpgradeCost(type, 2);
  if (level >= 3) totalSpent += getUpgradeCost(type, 3);
  return Math.round(totalSpent * 0.45);
}

export function getRepairCost(type: BuildingType, level: 1 | 2 | 3, condition: number): number {
  const missing = Math.max(0, 100 - condition);
  if (missing <= 0) return 0;
  let value = BUILDINGS[type].cost;
  if (level >= 2) value += getUpgradeCost(type, 2);
  if (level >= 3) value += getUpgradeCost(type, 3);
  return Math.max(25, Math.round((value * 0.38 * missing) / 100));
}

export function getLevelOutputMult(level: 1 | 2 | 3): number {
  return LEVEL_OUTPUT_MULT[level];
}

export function getLevelUpkeep(type: BuildingType, level: 1 | 2 | 3): number {
  return Math.round(BUILDINGS[type].upkeepPerHour * LEVEL_UPKEEP_MULT[level] * 10) / 10;
}

export function getParcelPurchaseCost(parcelsBought: number): number {
  return Math.round((1400 + parcelsBought * 750 + Math.pow(parcelsBought, 1.45) * 220) / 50) * 50;
}
