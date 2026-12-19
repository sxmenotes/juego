import { DecisionEvent } from '../types/game';

export function pickDecisionEvent(
  cleanRatio: number,
  cityLevel: number,
  hasWind: boolean
): DecisionEvent {
  const scale = 1 + (cityLevel - 1) * 0.2;
  const r = Math.random();

  if (r < 0.2) {
    const grant = Math.round((900 * scale) / 50) * 50;
    return {
      id: `evt-grant-${Date.now().toString(36)}`,
      title: 'Subvención Verde Municipal',
      description:
        'El ayuntamiento ofrece un incentivo especial por impulsar la transición energética. Elige cómo aprovecharlo.',
      category: 'opportunity',
      choices: [
        {
          id: 'cash_now',
          label: `Recibir +$${grant} hoy`,
          summary: 'Inyección inmediata de capital para expandir tu red.',
          tone: 'emerald',
          cashDelta: grant,
        },
        {
          id: 'tariff_boost',
          label: '+20% tarifa de venta (24h)',
          summary: 'Mayor rentabilidad horaria si ya tienes buena producción.',
          tone: 'cyan',
          buff: {
            label: 'Tarifa Verde +20%',
            hoursLeft: 24,
            priceMult: 1.2,
          },
        },
      ],
    };
  }

  if (r < 0.4 && hasWind) {
    const cost = Math.round((280 * scale) / 10) * 10;
    return {
      id: `evt-wind-${Date.now().toString(36)}`,
      title: 'Mantenimiento Preventivo Eólico',
      description:
        'Los sensores detectaron vibración leve en los rodamientos. ¿Realizar servicio inmediato?',
      category: 'risk',
      choices: [
        {
          id: 'pay_service',
          label: `Pagar servicio (-$${cost})`,
          summary: 'Mantiene tus aerogeneradores al 100% y aporta +6 I+D.',
          tone: 'emerald',
          cashDelta: -cost,
          rpDelta: 6,
        },
        {
          id: 'defer',
          label: 'Postergar mantenimiento',
          summary: 'Sin coste inmediato, pero -25% salida eólica durante 14h.',
          tone: 'amber',
          buff: {
            label: 'Eólica -25% (Desgaste)',
            hoursLeft: 14,
            windMult: 0.75,
          },
        },
      ],
    };
  }

  if (r < 0.58) {
    const cost = Math.round((500 * scale) / 50) * 50;
    const rp = Math.round(22 * scale);
    return {
      id: `evt-lab-${Date.now().toString(36)}`,
      title: 'Alianza con Laboratorio Privado',
      description:
        'Un consorcio tecnológico comparte patentes experimentales a cambio de financiación inicial.',
      category: 'opportunity',
      choices: [
        {
          id: 'fund_lab',
          label: `Financiar (-$${cost} → +${rp} I+D)`,
          summary: 'Acelera drásticamente tu árbol de investigación.',
          tone: 'cyan',
          cashDelta: -cost,
          rpDelta: rp,
        },
        {
          id: 'skip_lab',
          label: 'Rechazar oferta',
          summary: 'Conserva tu liquidez actual.',
          tone: 'slate',
        },
      ],
    };
  }

  if (r < 0.76) {
    const bonus = Math.round((1100 * scale) / 50) * 50;
    const extraMW = Math.round(12 + cityLevel * 4);
    return {
      id: `evt-ind-${Date.now().toString(36)}`,
      title: 'Pico Industrial Inesperado',
      description: `La zona industrial solicita +${extraMW} MW adicionales durante 12h por un pedido urgente.`,
      category: 'policy',
      choices: [
        {
          id: 'accept_surge',
          label: `Aceptar carga (+$${bonus})`,
          summary: `Suma +${extraMW} MW de demanda real durante 12h.`,
          tone: 'amber',
          cashDelta: bonus,
          buff: {
            label: `Pedido Urgente +${extraMW} MW`,
            hoursLeft: 12,
            extraDemandMW: extraMW,
          },
        },
        {
          id: 'decline_surge',
          label: 'Rechazar pedido',
          summary: 'Protege la estabilidad de la red sin penalización.',
          tone: 'slate',
        },
      ],
    };
  }

  if (r < 0.9) {
    const cost = Math.round((550 * scale) / 50) * 50;
    return {
      id: `evt-eff-${Date.now().toString(36)}`,
      title: 'Campaña de Eficiencia Urbana',
      description:
        'Incentivar electrodomésticos inteligentes puede recortar el consumo de la ciudad durante 2 días.',
      category: 'policy',
      choices: [
        {
          id: 'invest_eff',
          label: `Invertir (-$${cost})`,
          summary: '-10% demanda urbana total durante 48 horas.',
          tone: 'emerald',
          cashDelta: -cost,
          buff: {
            label: 'Eficiencia Urbana -10%',
            hoursLeft: 48,
            demandMult: 0.9,
          },
        },
        {
          id: 'ignore_eff',
          label: 'No invertir ahora',
          summary: 'Sin cambios en la demanda.',
          tone: 'slate',
        },
      ],
    };
  }

  // Environmental audit
  const isClean = cleanRatio >= 0.9;
  const reward = Math.round((750 * scale) / 50) * 50;
  const fine = Math.round((350 * scale) / 50) * 50;
  return {
    id: `evt-audit-${Date.now().toString(36)}`,
    title: 'Auditoría Ambiental Regional',
    description: isClean
      ? `¡Tu mix está al ${Math.round(cleanRatio * 100)}% limpio! El regulador quiere premiar tu desempeño.`
      : `Tu mix limpio está en ${Math.round(cleanRatio * 100)}% por el uso de Gas. Se exige compensación.`,
    category: isClean ? 'opportunity' : 'risk',
    choices: isClean
      ? [
          {
            id: 'claim_award',
            label: `Reclamar premio (+$${reward}, +12 I+D)`,
            summary: 'Excelencia ambiental certificada.',
            tone: 'emerald',
            cashDelta: reward,
            rpDelta: 12,
          },
        ]
      : [
          {
            id: 'pay_fine',
            label: `Pagar tasa ambiental (-$${fine})`,
            summary: 'Cierra la auditoría sin restricciones.',
            tone: 'amber',
            cashDelta: -fine,
          },
          {
            id: 'carbon_offset',
            label: 'Compensar con -10% tarifa (18h)',
            summary: 'Evita la multa directa pero reduce ingresos.',
            tone: 'slate',
            buff: {
              label: 'Compensación Carbono',
              hoursLeft: 18,
              priceMult: 0.9,
            },
          },
        ],
  };
}
