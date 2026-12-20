import { Contract, ContractKind } from '../types/game';

interface ContractTemplate {
  kind: ContractKind;
  title: string;
  description: string;
  durationHours: number;
  minStability: number;
  mwFactor: number;
  extraDemandFactor: number;
  targetMWhBase?: number;
}

const TEMPLATES: Record<'easy' | 'medium' | 'hard', ContractTemplate[]> = {
  easy: [
    {
      kind: 'stability_load',
      title: 'Distrito Residencial',
      description: 'Añade carga dedicada al barrio norte manteniendo la red estable.',
      durationHours: 14,
      minStability: 82,
      mwFactor: 0.72,
      extraDemandFactor: 0.25,
    },
    {
      kind: 'battery_reserve',
      title: 'Reserva Nocturna',
      description: 'Almacena energía de respaldo en baterías antes de que termine el plazo.',
      durationHours: 18,
      minStability: 75,
      mwFactor: 0.5,
      extraDemandFactor: 0,
      targetMWhBase: 35,
    },
  ],
  medium: [
    {
      kind: 'stability_load',
      title: 'Centro de Datos IA',
      description: 'Servidores de entrenamiento con alta demanda constante 24/7.',
      durationHours: 22,
      minStability: 86,
      mwFactor: 0.9,
      extraDemandFactor: 0.4,
    },
    {
      kind: 'zero_carbon',
      title: 'Operación Cero Carbono',
      description: 'Prohibido usar Turbina de Gas o importar energía durante el contrato.',
      durationHours: 18,
      minStability: 84,
      mwFactor: 0.82,
      extraDemandFactor: 0.15,
    },
  ],
  hard: [
    {
      kind: 'zero_carbon',
      title: 'Cumbre Climática',
      description: 'Suministro 100% renovable, sin Gas ni importación, con estabilidad élite.',
      durationHours: 26,
      minStability: 92,
      mwFactor: 1.0,
      extraDemandFactor: 0.3,
    },
    {
      kind: 'stability_load',
      title: 'Fábrica de Semiconductores',
      description: 'Demanda industrial masiva que no tolera caídas de voltaje.',
      durationHours: 24,
      minStability: 93,
      mwFactor: 1.05,
      extraDemandFactor: 0.55,
    },
    {
      kind: 'battery_reserve',
      title: 'Reserva Estratégica',
      description: 'Llena tus bancos de baterías para garantizar autonomía de emergencia.',
      durationHours: 24,
      minStability: 85,
      mwFactor: 0.75,
      extraDemandFactor: 0.15,
      targetMWhBase: 90,
    },
  ],
};

let contractCounter = 1;

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function createContract(difficulty: 'easy' | 'medium' | 'hard', cityLevel: number): Contract {
  const tpl = pick(TEMPLATES[difficulty]);
  const baseMW = 16 + cityLevel * 14;
  const diffRewardMult = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 1.75 : 2.8;
  const rewardCash = Math.round(((450 + cityLevel * 240) * diffRewardMult) / 50) * 50;
  const rewardRP =
    difficulty === 'easy' ? 7 + cityLevel : difficulty === 'medium' ? 14 + cityLevel * 2 : 24 + cityLevel * 3;
  const penaltyCash = Math.round((rewardCash * 0.35) / 50) * 50;
  const extraDemandMW = tpl.extraDemandFactor > 0 ? Math.round(baseMW * tpl.extraDemandFactor) : 0;
  const targetMWh = tpl.targetMWhBase ? Math.round(tpl.targetMWhBase + (cityLevel - 1) * 22) : undefined;

  return {
    id: `contract-${contractCounter++}-${Date.now().toString(36)}`,
    kind: tpl.kind,
    title: tpl.title,
    description: tpl.description,
    difficulty,
    durationHours: tpl.durationHours,
    elapsedHours: 0,
    minStability: tpl.minStability,
    minAvgMW: Math.round(baseMW * tpl.mwFactor),
    extraDemandMW,
    targetMWh,
    violatedZeroCarbon: false,
    rewardCash,
    rewardRP,
    penaltyCash,
    status: 'available',
    stabilitySum: 0,
    mwSum: 0,
    ticks: 0,
  };
}

export function generateInitialContracts(cityLevel: number): Contract[] {
  return [
    createContract('easy', cityLevel),
    createContract('medium', cityLevel),
    createContract('hard', cityLevel),
  ];
}
