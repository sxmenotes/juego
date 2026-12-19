import { ActiveCrisis, Difficulty } from '../types/game';

export const DIFFICULTY_META: Record<
  Difficulty,
  {
    label: string;
    desc: string;
    demandMult: number;
    blackoutFine: number;
    blackoutTrustLoss: number;
    crisisCooldownMin: number;
    crisisCooldownMax: number;
  }
> = {
  normal: {
    label: 'Normal',
    desc: 'Crecimiento moderado y crisis espaciadas.',
    demandMult: 0.9,
    blackoutFine: 300,
    blackoutTrustLoss: 16,
    crisisCooldownMin: 22,
    crisisCooldownMax: 30,
  },
  challenge: {
    label: 'Desafío',
    desc: 'Expansión agresiva y crisis reales. Recomendado.',
    demandMult: 1.08,
    blackoutFine: 450,
    blackoutTrustLoss: 24,
    crisisCooldownMin: 15,
    crisisCooldownMax: 22,
  },
  extreme: {
    label: 'Extremo',
    desc: 'Demanda brutal, cortes frecuentes y margen mínimo.',
    demandMult: 1.28,
    blackoutFine: 600,
    blackoutTrustLoss: 32,
    crisisCooldownMin: 11,
    crisisCooldownMax: 16,
  },
};

export function pickGridCrisis(cityLevel: number, difficulty: Difficulty): ActiveCrisis {
  const scale = 1 + (cityLevel - 1) * 0.22;
  const severity = difficulty === 'extreme' ? 1.15 : difficulty === 'normal' ? 0.9 : 1.0;
  const r = Math.random();

  if (r < 0.22) {
    return {
      id: `crisis-heat-${Date.now().toString(36)}`,
      kind: 'heat_dome',
      title: 'Domo Térmico Extremo',
      description: 'Climatización al límite. Viento desplomado e interconexión saturada.',
      hoursLeft: 12,
      durationHours: 12,
      demandMult: Math.round((1 + 0.55 * severity) * 100) / 100,
      windMult: 0.35,
      importCapMW: 10,
      survivalRewardCash: Math.round((900 * scale) / 50) * 50,
      survivalRewardTrust: 8,
    };
  }

  if (r < 0.44) {
    return {
      id: `crisis-geo-${Date.now().toString(36)}`,
      kind: 'geomagnetic_storm',
      title: 'Tormenta Geomagnética',
      description: 'Interconexión externa CORTADA a 0 MW y paneles solares severamente afectados.',
      hoursLeft: 11,
      durationHours: 11,
      demandMult: 1.2,
      solarMult: 0.15,
      importCapMW: 0,
      survivalRewardCash: Math.round((1100 * scale) / 50) * 50,
      survivalRewardTrust: 10,
    };
  }

  if (r < 0.66) {
    const repairCost = Math.round((650 * scale) / 50) * 50;
    return {
      id: `crisis-cascade-${Date.now().toString(36)}`,
      kind: 'grid_cascade',
      title: 'Avería en Cascada',
      description: 'Fallo en transformadores principales: -40% de generación hasta reparar o resistir.',
      hoursLeft: 10,
      durationHours: 10,
      genMult: 0.6,
      repairCost,
      survivalRewardTrust: 6,
    };
  }

  if (r < 0.84) {
    return {
      id: `crisis-embargo-${Date.now().toString(36)}`,
      kind: 'supply_embargo',
      title: 'Crisis de Suministro',
      description: 'Mantenimiento disparado x2.2, demanda alta e interconexión limitada a 8 MW.',
      hoursLeft: 14,
      durationHours: 14,
      upkeepMult: 2.2,
      demandMult: 1.25,
      importCapMW: 8,
      survivalRewardCash: Math.round((950 * scale) / 50) * 50,
      survivalRewardTrust: 8,
    };
  }

  return {
    id: `crisis-rescue-${Date.now().toString(36)}`,
    kind: 'regional_rescue',
    title: 'Apagón en Ciudad Vecina',
    description: '¡Rescate obligatorio! +45% de demanda temporal. Gran premio si evitas apagones.',
    hoursLeft: 10,
    durationHours: 10,
    demandMult: 1.45,
    survivalRewardCash: Math.round((1800 * scale) / 50) * 50,
    survivalRewardTrust: 15,
  };
}
