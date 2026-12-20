import { ActiveCrisis, Difficulty, GRID_SIZE } from '../types/game';

export const DIFFICULTY_META: Record<
  Difficulty,
  {
    label: string;
    desc: string;
    demandMult: number;
    priceMult: number;
    upkeepMult: number;
    blackoutFine: number;
    blackoutTrustLoss: number;
    crisisCooldownMin: number;
    crisisCooldownMax: number;
  }
> = {
  normal: {
    label: 'Normal',
    desc: 'Margen económico moderado y desastres más espaciados.',
    demandMult: 0.92,
    priceMult: 1.05,
    upkeepMult: 0.92,
    blackoutFine: 350,
    blackoutTrustLoss: 16,
    crisisCooldownMin: 24,
    crisisCooldownMax: 32,
  },
  challenge: {
    label: 'Desafío',
    desc: 'Economía ajustada, demanda imparable y desastres reales. Recomendado.',
    demandMult: 1.1,
    priceMult: 0.92,
    upkeepMult: 1.08,
    blackoutFine: 550,
    blackoutTrustLoss: 24,
    crisisCooldownMin: 16,
    crisisCooldownMax: 24,
  },
  extreme: {
    label: 'Extremo',
    desc: 'Márgenes muy estrechos, desastres frecuentes y cero piedad.',
    demandMult: 1.28,
    priceMult: 0.84,
    upkeepMult: 1.22,
    blackoutFine: 750,
    blackoutTrustLoss: 32,
    crisisCooldownMin: 12,
    crisisCooldownMax: 18,
  },
};

/**
 * Picks one of 12 varied disasters/crises.
 * Every disaster begins in a 'warning' phase (with clear countdown and prepTip) before ramping into 'active'!
 */
export function pickGridCrisis(
  cityLevel: number,
  difficulty: Difficulty,
  hasRadar: boolean,
  lastKind?: string
): ActiveCrisis {
  const scale = 1 + (cityLevel - 1) * 0.22;
  const severity = difficulty === 'extreme' ? 1.15 : difficulty === 'normal' ? 0.9 : 1.0;
  const warnBonus = hasRadar ? 4 : 0;

  // Deterministic-feeling varied pool avoiding repeating the exact last crisis
  const allFactories: Array<{ kind: ActiveCrisis['kind']; build: () => ActiveCrisis }> = [
    {
      kind: 'heat_dome',
      build: () => ({
        id: `crisis-heat-${Date.now().toString(36)}`,
        kind: 'heat_dome',
        title: 'Domo Térmico Extremo',
        description: 'Ola de calor severa: demanda +55%, viento cae al 40% e interconexión saturada a 12 MW.',
        prepTip: 'Carga baterías en modo Reserva y refuerza potencia base antes de que llegue.',
        phase: 'warning',
        warningHoursLeft: 6 + warnBonus,
        hoursLeft: 13,
        durationHours: 13,
        demandMult: Math.round((1 + 0.55 * severity) * 100) / 100,
        windMult: 0.4,
        importCapMW: 12,
        survivalRewardCash: Math.round((900 * scale) / 50) * 50,
        survivalRewardTrust: 8,
      }),
    },
    {
      kind: 'cold_snap',
      build: () => ({
        id: 'crisis-cold-' + Date.now().toString(36),
        kind: 'cold_snap',
        title: 'Ola Polar Ártica',
        description: 'Calefacción eléctrica al máximo (+50% demanda) y paneles solares cubiertos de escarcha (35%).',
        prepTip: 'Prepara eólica, hidro o gas de respaldo; el solar rendirá muy poco.',
        phase: 'warning',
        warningHoursLeft: 6 + warnBonus,
        hoursLeft: 14,
        durationHours: 14,
        demandMult: Math.round((1 + 0.5 * severity) * 100) / 100,
        solarMult: 0.35,
        windMult: 1.15,
        survivalRewardCash: Math.round((950 * scale) / 50) * 50,
        survivalRewardTrust: 8,
      }),
    },
    {
      kind: 'geomagnetic_storm',
      build: () => ({
        id: `crisis-geo-${Date.now().toString(36)}`,
        kind: 'geomagnetic_storm',
        title: 'Tormenta Geomagnética',
        description: 'Corta la interconexión externa a 0 MW y reduce el solar al 25%. Puede dañar subestaciones.',
        prepTip: 'No podrás importar energía: llena tus baterías y prepara generación local.',
        phase: 'warning',
        warningHoursLeft: 6 + warnBonus,
        hoursLeft: 11,
        durationHours: 11,
        demandMult: 1.18,
        solarMult: 0.25,
        importCapMW: 0,
        damageRate: 0.14 * severity,
        damageTypes: ['substation', 'solar'],
        survivalRewardCash: Math.round((1200 * scale) / 50) * 50,
        survivalRewardTrust: 10,
      }),
    },
    {
      kind: 'wildfire',
      build: () => {
        // Focus on a highland/edge sector
        const cx = Math.random() < 0.5 ? 3 : 12;
        const cy = Math.random() < 0.5 ? 3 : 12;
        return {
          id: `crisis-fire-${Date.now().toString(36)}`,
          kind: 'wildfire',
          title: 'Incendio Forestal',
          description: 'El humo oscurece el sol (55%) y el fuego daña plantas en la zona roja del mapa.',
          prepTip: 'Observa el área roja marcada en el mapa y ten caja lista para reparar daños.',
          phase: 'warning',
          warningHoursLeft: 5 + warnBonus,
          hoursLeft: 12,
          durationHours: 12,
          solarMult: 0.55,
          demandMult: 1.15,
          damageRate: 0.35 * severity,
          area: { x: cx, y: cy, r: 4.2 },
          survivalRewardCash: Math.round((1050 * scale) / 50) * 50,
          survivalRewardTrust: 9,
        };
      },
    },
    {
      kind: 'flood',
      build: () => ({
        id: `crisis-flood-${Date.now().toString(36)}`,
        kind: 'flood',
        title: 'Crecida del Río',
        description: 'Las turbinas hidroeléctricas rinden +20%, pero la riada daña estructuras sobre el Río.',
        prepTip: 'Prepara fondos de mantenimiento para tus plantas fluviales.',
        phase: 'warning',
        warningHoursLeft: 5 + warnBonus,
        hoursLeft: 12,
        durationHours: 12,
        hydroMult: 1.2,
        windMult: 1.2,
        damageRate: 0.3 * severity,
        damageTerrains: ['river'],
        survivalRewardCash: Math.round((850 * scale) / 50) * 50,
        survivalRewardTrust: 7,
      }),
    },
    {
      kind: 'drought',
      build: () => ({
        id: `crisis-drought-${Date.now().toString(36)}`,
        kind: 'drought',
        title: 'Sequía Prolongada',
        description: 'El caudal del río cae drásticamente: Hidroeléctricas al 30% y demanda +20%.',
        prepTip: 'Compensa la pérdida hidroeléctrica con solar, eólica o geotérmica.',
        phase: 'warning',
        warningHoursLeft: 7 + warnBonus,
        hoursLeft: 16,
        durationHours: 16,
        hydroMult: 0.3,
        demandMult: 1.2,
        solarMult: 1.15,
        survivalRewardCash: Math.round((950 * scale) / 50) * 50,
        survivalRewardTrust: 8,
      }),
    },
    {
      kind: 'earthquake',
      build: () => ({
        id: `crisis-quake-${Date.now().toString(36)}`,
        kind: 'earthquake',
        title: 'Temblor Sísmico',
        description: 'Sacudida rápida que averiará varias instalaciones al impactar. Sin aviso largo.',
        prepTip: 'Guarda liquidez para reparar las plantas afectadas justo tras el impacto.',
        phase: 'warning',
        warningHoursLeft: 2.5 + warnBonus * 0.5,
        hoursLeft: 6,
        durationHours: 6,
        onsetDamageCount: Math.max(2, Math.round((2 + cityLevel * 0.35) * severity)),
        demandMult: 1.1,
        survivalRewardCash: Math.round((800 * scale) / 50) * 50,
        survivalRewardTrust: 8,
      }),
    },
    {
      kind: 'cyberattack',
      build: () => ({
        id: `crisis-cyber-${Date.now().toString(36)}`,
        kind: 'cyberattack',
        title: 'Ciberataque SCADA',
        description: 'Intrusión en el despacho: bloquea la descarga de baterías hasta pagar mitigación o esperar.',
        prepTip: 'Sin baterías activas necesitarás generación directa (o Ciberdefensa SCADA en I+D).',
        phase: 'warning',
        warningHoursLeft: 4 + warnBonus,
        hoursLeft: 9,
        durationHours: 9,
        batteryLock: true,
        repairCost: Math.round((750 * scale) / 50) * 50,
        survivalRewardCash: Math.round((900 * scale) / 50) * 50,
        survivalRewardTrust: 9,
      }),
    },
    {
      kind: 'grid_cascade',
      build: () => ({
        id: `crisis-cascade-${Date.now().toString(36)}`,
        kind: 'grid_cascade',
        title: 'Avería en Transformadores',
        description: 'Fallo gradual en línea troncal (-35% generación en pico). Puedes reparar de urgencia.',
        prepTip: 'Ten caja para reparación urgente o activa Overdrive / Racionamiento.',
        phase: 'warning',
        warningHoursLeft: 4.5 + warnBonus,
        hoursLeft: 10,
        durationHours: 10,
        genMult: 0.65,
        repairCost: Math.round((850 * scale) / 50) * 50,
        survivalRewardTrust: 7,
      }),
    },
    {
      kind: 'supply_embargo',
      build: () => ({
        id: `crisis-embargo-${Date.now().toString(36)}`,
        kind: 'supply_embargo',
        title: 'Crisis de Suministros',
        description: 'Escasez de repuestos y combustible: mantenimiento ×2.1 e interconexión máx 8 MW.',
        prepTip: 'Evita usar Gas caro u Overdrive si tu caja está justa.',
        phase: 'warning',
        warningHoursLeft: 6 + warnBonus,
        hoursLeft: 14,
        durationHours: 14,
        upkeepMult: 2.1,
        demandMult: 1.18,
        importCapMW: 8,
        survivalRewardCash: Math.round((1000 * scale) / 50) * 50,
        survivalRewardTrust: 8,
      }),
    },
    {
      kind: 'regional_rescue',
      build: () => ({
        id: `crisis-rescue-${Date.now().toString(36)}`,
        kind: 'regional_rescue',
        title: 'Rescate a Ciudad Vecina',
        description: 'Demanda de emergencia +42% para socorrer a la región. Gran recompensa si no hay apagones.',
        prepTip: 'Prepara baterías llenas y reserva margen de generación.',
        phase: 'warning',
        warningHoursLeft: 5 + warnBonus,
        hoursLeft: 10,
        durationHours: 10,
        demandMult: 1.42,
        survivalRewardCash: Math.round((1850 * scale) / 50) * 50,
        survivalRewardTrust: 15,
      }),
    },
    {
      kind: 'population_boom',
      build: () => ({
        id: `crisis-boom-${Date.now().toString(36)}`,
        kind: 'population_boom',
        title: 'Oleada Industrial y Demográfica',
        description: 'Nuevas fábricas y residentes: +30% demanda temporal y +7% de consumo permanente al terminar.',
        prepTip: 'Expande tu capacidad base de inmediato; parte del consumo llegará para quedarse.',
        phase: 'warning',
        warningHoursLeft: 7 + warnBonus,
        hoursLeft: 12,
        durationHours: 12,
        demandMult: 1.3,
        permanentDemandBoost: 1.07,
        survivalRewardCash: Math.round((1200 * scale) / 50) * 50,
        survivalRewardTrust: 10,
      }),
    },
  ];

  // Filter out last crisis kind & keep grid center sanity (avoid area out of bounds)
  const pool = allFactories.filter((f) => f.kind !== lastKind);
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const c = chosen.build();
  if (c.area) {
    c.area.x = Math.max(2, Math.min(GRID_SIZE - 3, c.area.x));
    c.area.y = Math.max(2, Math.min(GRID_SIZE - 3, c.area.y));
  }
  return c;
}
