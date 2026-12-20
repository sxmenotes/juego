export type TerrainType = 'plains' | 'highland' | 'river' | 'city' | 'industrial';

export type BuildingType =
  | 'solar'
  | 'wind'
  | 'battery'
  | 'gas'
  | 'hydro'
  | 'geothermal'
  | 'substation'
  | 'research_lab'
  | 'fusion';

export type WeatherType = 'clear' | 'windy' | 'cloudy' | 'heatwave' | 'storm';

export type GameSpeed = 0 | 1 | 2 | 4;

/**
 * auto      → Equilibrio: carga con excedentes y descarga ante cualquier déficit.
 * reserve   → Reserva de crisis: carga y NO descarga salvo emergencia (red < 60%).
 * arbitrage → Arbitraje (requiere I+D): compra barato al mercado y vende en hora punta.
 */
export type BatteryMode = 'auto' | 'reserve' | 'arbitrage';

export type Difficulty = 'normal' | 'challenge' | 'extreme';

export type CrisisKind =
  | 'heat_dome'
  | 'geomagnetic_storm'
  | 'grid_cascade'
  | 'supply_embargo'
  | 'regional_rescue'
  | 'wildfire'
  | 'flood'
  | 'earthquake'
  | 'cyberattack'
  | 'drought'
  | 'cold_snap'
  | 'population_boom';

export interface CrisisArea {
  x: number;
  y: number;
  r: number;
}

export interface ActiveCrisis {
  id: string;
  kind: CrisisKind;
  title: string;
  description: string;
  prepTip: string;
  phase: 'warning' | 'active';
  warningHoursLeft: number;
  hoursLeft: number;
  durationHours: number;
  demandMult?: number;
  solarMult?: number;
  windMult?: number;
  hydroMult?: number;
  genMult?: number;
  upkeepMult?: number;
  importCapMW?: number;
  batteryLock?: boolean;
  repairCost?: number;
  damageRate?: number; // probability per hour, per exposed building, at full intensity
  damageTypes?: BuildingType[];
  damageTerrains?: TerrainType[];
  area?: CrisisArea;
  onsetDamageCount?: number; // earthquake: buildings hit instantly at onset
  permanentDemandBoost?: number;
  survivalRewardCash?: number;
  survivalRewardTrust?: number;
  hadBlackoutDuringCrisis?: boolean;
  buildingsDamaged?: number;
}

export interface GridCoord {
  x: number;
  y: number;
}

export interface BuildingInstance {
  id: string;
  type: BuildingType;
  level: 1 | 2 | 3;
  builtAtHour: number;
  condition?: number; // 0..100 (100 = nuevo). Afecta la producción.
}

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  building: BuildingInstance | null;
  owned: boolean;
}

export interface SynergyBonus {
  source: string;
  label: string;
  multiplierBonus: number;
  kind: 'output' | 'storage' | 'research';
}

export interface SynergyResult {
  totalMultiplier: number;
  bonuses: SynergyBonus[];
  linkedCoords: GridCoord[];
}

export type ContractKind = 'stability_load' | 'battery_reserve' | 'zero_carbon';

export interface Contract {
  id: string;
  kind: ContractKind;
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  durationHours: number;
  elapsedHours: number;
  minStability: number;
  minAvgMW: number;
  extraDemandMW: number;
  targetMWh?: number;
  violatedZeroCarbon?: boolean;
  rewardCash: number;
  rewardRP: number;
  penaltyCash: number;
  status: 'available' | 'active' | 'completed' | 'failed';
  stabilitySum: number;
  mwSum: number;
  ticks: number;
}

export type TechBranch = 'generation' | 'storage' | 'grid' | 'resilience';

export interface TechNode {
  id: string;
  branch: TechBranch;
  tier: 1 | 2 | 3 | 4 | 5;
  name: string;
  description: string;
  effectLabel: string;
  costRP: number;
  costCash: number;
  requires?: string[];
  exclusiveWith?: string;
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  rewardCash: number;
  rewardRP: number;
  completed: boolean;
  claimed: boolean;
}

export interface ActiveBuff {
  id: string;
  label: string;
  hoursLeft: number;
  priceMult?: number;
  windMult?: number;
  demandMult?: number;
  extraDemandMW?: number;
}

export interface DecisionChoice {
  id: string;
  label: string;
  summary: string;
  tone: 'emerald' | 'amber' | 'cyan' | 'slate';
  cashDelta?: number;
  rpDelta?: number;
  buff?: Omit<ActiveBuff, 'id'>;
}

export interface DecisionEvent {
  id: string;
  title: string;
  description: string;
  category: 'opportunity' | 'risk' | 'policy';
  choices: DecisionChoice[];
}

export interface TelemetryPoint {
  totalHour: number;
  demandMW: number;
  supplyMW: number;
  batterySoC: number;
  cash: number;
  netCashflow: number;
  spotPrice: number;
}

export interface FloatingText {
  id: string;
  gridX: number;
  gridY: number;
  text: string;
  color: string;
  createdAt: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  timestamp: number;
}

export interface TickStats {
  demandMW: number;
  contractDemandMW: number;
  generationMW: number;
  solarMW: number;
  windMW: number;
  gasMW: number;
  hydroMW: number;
  geoMW: number;
  fusionMW: number;
  importedMW: number;
  exportedMW: number;
  curtailedMW: number;
  batteryDeltaMW: number; // + cargando, − descargando
  batteryGridBuyMW: number; // MW comprados al mercado para cargar (arbitraje)
  batteryStatus: string;
  importStatus: string;
  importCapMW: number;
  importPrice: number;
  deliveredMW: number;
  netMW: number;
  revenuePerHour: number;
  exportRevPerHour: number;
  importCostPerHour: number;
  carbonTaxPerHour: number;
  upkeepPerHour: number;
  subsidyPerHour: number;
  loanRepayPerHour: number;
  loanInterestPerHour: number;
  netCashflowPerHour: number;
  spotPrice: number;
  cleanRatio: number;
  rpPerHour: number;
  researchRatePerHour: number;
  maxChargeMW: number;
  maxDischargeMW: number;
}

export interface GameStats {
  totalRevenue: number;
  totalUpkeep: number;
  totalSubsidies: number;
  totalCarbonTax: number;
  blackouts: number;
  buildingsBuilt: number;
  contractsCompleted: number;
  eventsResolved: number;
  peakDemandMW: number;
  crisesSurvived: number;
  cityTilesCount: number;
  buildingsDamaged: number;
}

export interface GameState {
  version: number;
  difficulty: Difficulty;
  grid: Tile[][];
  cash: number;
  loanDebt: number;
  researchPoints: number; // reserva de I+D (bonos de contratos, misiones, eventos y labs sin proyecto)
  activeResearchId: string | null;
  researchProgress: Record<string, number>;
  researchPaid: string[];
  parcelsBought: number;
  totalHours: number;
  day: number;
  hourOfDay: number;
  speed: GameSpeed;
  weather: WeatherType;
  nextWeather: WeatherType;
  nextWeather2: WeatherType;
  weatherHoursLeft: number;
  cityLevel: number;
  cityXP: number;
  cityXPToNext: number;
  demandGrowthMult: number;
  stability: number;
  trust: number;
  rationingEnabled: boolean;
  overdriveHoursLeft: number;
  overdriveCooldownHours: number;
  activeCrisis: ActiveCrisis | null;
  crisisCooldownHours: number;
  gameOver: boolean;
  victoryAchieved: boolean;
  victoryDismissed: boolean;
  batteryChargeMWh: number;
  batteryCapacityMWh: number;
  batteryMode: BatteryMode;
  autoImportEnabled: boolean;
  lastTickStats: TickStats;
  unlockedTechIds: string[];
  contracts: Contract[];
  missions: Mission[];
  activeBuffs: ActiveBuff[];
  activeEvent: DecisionEvent | null;
  eventCooldownHours: number;
  telemetry: TelemetryPoint[];
  lastTelemetryHour: number;
  stats: GameStats;
  pendingNotifications: Omit<NotificationItem, 'id' | 'timestamp'>[];
  pendingBlackoutEvent: boolean;
}

export interface BuildingDefinition {
  type: BuildingType;
  name: string;
  shortName: string;
  description: string;
  synergyTip: string;
  cost: number;
  upkeepPerHour: number;
  baseOutputMW: number;
  baseStorageMWh: number;
  maxFlowMW: number;
  baseRPPerHour: number;
  cleanScore: number;
  allowedTerrains: TerrainType[];
  requiredTechId?: string;
  accentColor: string;
  hotkey: string;
  category: 'generation' | 'storage' | 'support';
}

export interface WeatherMeta {
  id: WeatherType;
  name: string;
  solarMult: number;
  windMult: number;
  demandMult: number;
  priceMult: number;
  color: string;
}

export const GRID_SIZE = 16;
export const GRID_CENTER = (GRID_SIZE - 1) / 2;
export const PARCEL_SIZE = 4;

export const LEVEL_OUTPUT_MULT: Record<1 | 2 | 3, number> = {
  1: 1.0,
  2: 1.5,
  3: 2.15,
};

export const LEVEL_UPGRADE_COST_MULT: Record<2 | 3, number> = {
  2: 1.4,
  3: 2.2,
};

export const LEVEL_UPKEEP_MULT: Record<1 | 2 | 3, number> = {
  1: 1.0,
  2: 1.35,
  3: 1.75,
};
