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
    desc: 'Progresión equilibrada y tiempo amplio para prepararse.',
    demandMult: 0.94,
    priceMult: 1.0,
    upkeepMult: 0.95,
    blackoutFine: 320,
    blackoutTrustLoss: 14,
    crisisCooldownMin: 34,
    crisisCooldownMax: 44,
  },
  challenge: {
    label: 'Desafío',
    desc: 'Economía exigente, crecimiento constante y eventos estratégicos. Recomendado.',
    demandMult: 1.08,
    priceMult: 0.92,
    upkeepMult: 1.08,
    blackoutFine: 480,
    blackoutTrustLoss: 20,
    crisisCooldownMin: 28,
    crisisCooldownMax: 36,
  },
  extreme: {
    label: 'Extremo',
    desc: 'Márgenes muy ajustados y máxima presión operativa.',
    demandMult: 1.22,
    priceMult: 0.85,
    upkeepMult: 1.18,
    blackoutFine: 650,
    blackoutTrustLoss: 26,
    crisisCooldownMin: 22,
    crisisCooldownMax: 30,
  },
};

/**
 * Fair, strategic crises with generous warning time (10-16h) and readable, non-instant-kill modifiers
 * so players ALWAYS have room to build, upgrade, or prepare!
 */
export function pickGridCrisis(
  cityLevel: number,
  difficulty: Difficulty,
  hasRadar: boolean,
  lastKind?: string
): ActiveCrisis {
  const scale = 1 + (cityLevel - 1) * 0.18;
  const severity = difficulty === 'extreme' ? 1.12 : difficulty === 'normal' ? 0.88 : 1.0;
  const warnBonus = hasRadar ? 6 : 0;

  const allFactories: Array<{ kind: ActiveCrisis['kind']; build: () => ActiveCrisis }> = [
    {
      kind: 'heat_dome',
      build: () => ({
        id: `crisis-heat-${Date.now().toString(36)}`,
        kind: 'heat_dome',
        title: 'Ola de Calor Regional',
        description: 'Aire acondicionado al máximo (+30% demanda) y poco viento (60%).',
        prepTip: 'Refuerza energía solar, hidro o baterías antes de que empiece.',
        phase: 'warning',
        warningHoursLeft: 10 + warnBonus,
        hoursLeft: 12,
        durationHours: 12,
        demandMult: Math.round((1 + 0.3 * severity) * 100) / 100,
        windMult: 0.6,
        survivalRewardCash: Math.round((650 * scale) / 50) * 50,
        survivalRewardTrust: 7,
      }),
    },
    {
      kind: 'cold_snap',
      build: () => ({
        id: 'crisis-cold-' + Date.now().toString(36),
        kind: 'cold_snap',
        title: 'Frente Frío Polar',
        description: 'Calefacción alta (+28% demanda) y menor luz solar (55%), pero buen viento.',
        prepTip: 'Apóyate en aerogeneradores, hidro o baterías.',
        phase: 'warning',
        warningHoursLeft: 10 + warnBonus,
        hoursLeft: 12,
        durationHours: 12,
        demandMult: Math.round((1 + 0.28 * severity) * 100) / 100,
        solarMult: 0.55,
        windMult: 1.15,
        survivalRewardCash: Math.round((650 * scale) / 50) * 50,
        survivalRewardTrust: 7,
      }),
    },
    {
      kind: 'geomagnetic_storm',
      build: () => ({
        id: `crisis-geo-${Date.now().toString(36)}`,
        kind: 'geomagnetic_storm',
        title: 'Tormenta Solar',
        description: 'Se desconecta el respaldo regional (0 MW importables) durante 10h.',
        prepTip: 'Asegúrate de cubrir toda la demanda con tus propias plantas y baterías.',
        phase: 'warning',
        warningHoursLeft: 11 + warnBonus,
        hoursLeft: 10,
        durationHours: 10,
        demandMult: 1.1,
        importCapMW: 0,
        survivalRewardCash: Math.round((800 * scale) / 50) * 50,
        survivalRewardTrust: 9,
      }),
    },
    {
      kind: 'wildfire',
      build: () => {
        const cx = Math.random() < 0.5 ? 4 : 11;
        const cy = Math.random() < 0.5 ? 4 : 11;
        return {
          id: `crisis-fire-${Date.now().toString(36)}`,
          kind: 'wildfire',
          title: 'Incendio Cercano',
          description: 'El humo reduce el solar al 70% y desgasta plantas dentro del área marcada.',
          prepTip: 'Activa Bots de Mantenimiento o ten fondos para reparar la zona afectada.',
          phase: 'warning',
          warningHoursLeft: 10 + warnBonus,
          hoursLeft: 11,
          durationHours: 11,
          solarMult: 0.7,
          demandMult: 1.1,
          damageRate: 0.18 * severity,
          area: { x: cx, y: cy, r: 3.8 },
          survivalRewardCash: Math.round((700 * scale) / 50) * 50,
          survivalRewardTrust: 8,
        };
      },
    },
    {
      kind: 'drought',
      build: () => ({
        id: `crisis-drought-${Date.now().toString(36)}`,
        kind: 'drought',
        title: 'Estiaje del Río',
        description: 'Baja el caudal del río: las Hidroeléctricas rinden al 55% temporalmente.',
        prepTip: 'Compensa con energía solar, eólica o geotérmica.',
        phase: 'warning',
        warningHoursLeft: 11 + warnBonus,
        hoursLeft: 14,
        durationHours: 14,
        hydroMult: 0.55,
        demandMult: 1.12,
        solarMult: 1.1,
        survivalRewardCash: Math.round((650 * scale) / 50) * 50,
        survivalRewardTrust: 7,
      }),
    },
    {
      kind: 'grid_cascade',
      build: () => ({
        id: `crisis-cascade-${Date.now().toString(36)}`,
        kind: 'grid_cascade',
        title: 'Sobrecarga en Línea Troncal',
        description: 'Pérdida temporal del 22% de transmisión. Puedes repararla antes con efectivo.',
        prepTip: 'Guarda margen de generación o liquidez para reparación rápida.',
        phase: 'warning',
        warningHoursLeft: 9 + warnBonus,
        hoursLeft: 10,
        durationHours: 10,
        genMult: 0.78,
        repairCost: Math.round((650 * scale) / 50) * 50,
        survivalRewardTrust: 7,
      }),
    },
    {
      kind: 'regional_rescue',
      build: () => ({
        id: `crisis-rescue-${Date.now().toString(36)}`,
        kind: 'regional_rescue',
        title: 'Apoyo a Ciudad Vecina',
        description: 'Solicitan +28% de energía extra durante 10h. Buen premio si evitas apagones.',
        prepTip: 'Prepara baterías cargadas o instala un generador extra.',
        phase: 'warning',
        warningHoursLeft: 10 + warnBonus,
        hoursLeft: 10,
        durationHours: 10,
        demandMult: 1.28,
        survivalRewardCash: Math.round((1100 * scale) / 50) * 50,
        survivalRewardTrust: 12,
      }),
    },
    {
      kind: 'population_boom',
      build: () => ({
        id: `crisis-boom-${Date.now().toString(36)}`,
        kind: 'population_boom',
        title: 'Expansión Industrial',
        description: 'Nuevas empresas conectándose: +22% demanda actual y +5% permanente al concluir.',
        prepTip: 'Amplía tu generación base para absorber el nuevo escalón de consumo.',
        phase: 'warning',
        warningHoursLeft: 12 + warnBonus,
        hoursLeft: 12,
        durationHours: 12,
        demandMult: 1.22,
        permanentDemandBoost: 1.05,
        survivalRewardCash: Math.round((850 * scale) / 50) * 50,
        survivalRewardTrust: 9,
      }),
    },
  ];

  const pool = allFactories.filter((f) => f.kind !== lastKind);
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const c = chosen.build();
  if (c.area) {
    c.area.x = Math.max(2, Math.min(GRID_SIZE - 3, c.area.x));
    c.area.y = Math.max(2, Math.min(GRID_SIZE - 3, c.area.y));
  }
  return c;
}
