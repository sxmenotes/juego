import { Mission } from '../types/game';

export function createInitialMissions(): Mission[] {
  return [
    {
      id: 'first_gen',
      title: 'Primera Energía',
      description: 'Construye un Parque Solar o Aerogenerador.',
      rewardCash: 300,
      rewardRP: 0,
      completed: false,
      claimed: false,
    },
    {
      id: 'first_battery',
      title: 'Reserva Nocturna',
      description: 'Construye un Banco de Baterías para sobrevivir la noche.',
      rewardCash: 400,
      rewardRP: 0,
      completed: false,
      claimed: false,
    },
    {
      id: 'first_synergy',
      title: 'Sinergia de Red',
      description: 'Coloca una Subestación junto a un generador o batería.',
      rewardCash: 550,
      rewardRP: 5,
      completed: false,
      claimed: false,
    },
    {
      id: 'survive_night',
      title: 'Primera Noche Superada',
      description: 'Alcanza el Día 2 sin sufrir ningún apagón.',
      rewardCash: 750,
      rewardRP: 10,
      completed: false,
      claimed: false,
    },
    {
      id: 'first_tech',
      title: 'Impulso Científico',
      description: 'Construye un Centro de I+D y desbloquea 1 tecnología.',
      rewardCash: 1000,
      rewardRP: 0,
      completed: false,
      claimed: false,
    },
    {
      id: 'first_contract',
      title: 'Contrato Cumplido',
      description: 'Completa tu primer contrato municipal.',
      rewardCash: 1500,
      rewardRP: 25,
      completed: false,
      claimed: false,
    },
  ];
}
