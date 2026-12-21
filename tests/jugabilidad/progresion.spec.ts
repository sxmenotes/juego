import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  abrirJuego,
  assertEstadoSano,
  attachErrorCollectors,
  avanzarHoras,
  getState,
} from './helpers';

test.describe('4. Progresión y balance (simulación con bot voraz)', () => {
  test.setTimeout(120_000);
  let errores: string[] = [];

  test.beforeEach(async ({ page }) => {
    errores = attachErrorCollectors(page);
  });

  test.afterEach(() => {
    expect(errores, 'errores JS durante progresión').toEqual([]);
  });

  test('bot voraz progresa con economía ajustada, investiga niveles y registra balance.json', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'normal' });

    const snapshots: Array<{
      hour: number;
      day: number;
      cash: number;
      cityLevel: number;
      demandMW: number;
      generationMW: number;
      stability: number;
      trust: number;
      unlockedTechs: number;
    }> = [];

    let maxWaitBetweenBuysHours = 0;
    let hoursSinceLastBuy = 0;

    // Simular 96 horas de juego (4 días completos) paso a paso con decisiones de bot voraz
    for (let h = 1; h <= 96; h++) {
      await avanzarHoras(page, 1, 4);
      hoursSinceLastBuy += 1;

      const acted = await page.evaluate(() => {
        const g = (window as unknown as {
          __game: {
            getState: () => ReturnType<typeof import('../../src/engine/simulation').createInitialState>;
            actions: {
              selectTool: (t: 'solar' | 'wind' | 'battery' | 'research_lab' | 'hydro' | null) => void;
              buildOnTile: (x: number, y: number) => boolean;
              researchTech: (id: string) => void;
              claimMission: (id: string) => void;
            };
          };
        }).__game;

        const st = g.getState();
        // Reclamar misiones listas
        for (const m of st.missions) {
          if (m.completed && !m.claimed) g.actions.claimMission(m.id);
        }

        // Contar centros de I+D e iniciar investigaciones por orden de prioridad si ya hay laboratorio
        let labCount = 0;
        let freeHill: { x: number; y: number } | null = null;
        let freePlain: { x: number; y: number } | null = null;
        let freeRiver: { x: number; y: number } | null = null;
        let upgradeableTile: { x: number; y: number; type: 'solar' | 'wind' } | null = null;

        const hasSolarLv2 = st.unlockedTechIds.includes('solar_lv2');
        const hasWindLv2 = st.unlockedTechIds.includes('wind_lv2');

        for (let y = 0; y < st.grid.length; y++) {
          for (let x = 0; x < st.grid[y].length; x++) {
            const tile = st.grid[y][x];
            if (!tile.owned) continue;
            if (tile.building) {
              if (tile.building.type === 'research_lab') labCount++;
              if (tile.building.type === 'solar' && tile.building.level === 1 && hasSolarLv2 && !upgradeableTile) {
                upgradeableTile = { x, y, type: 'solar' };
              }
              if (tile.building.type === 'wind' && tile.building.level === 1 && hasWindLv2 && !upgradeableTile) {
                upgradeableTile = { x, y, type: 'wind' };
              }
              continue;
            }
            if (tile.terrain === 'highland' && !freeHill) freeHill = { x, y };
            if (tile.terrain === 'plains' && !freePlain) freePlain = { x, y };
            if (tile.terrain === 'river' && !freeRiver) freeRiver = { x, y };
          }
        }

        if (labCount > 0 && !st.activeResearchId) {
          const researchQueue = [
            'predictive_maint',
            'auto_repair_bots',
            'solar_lv2',
            'wind_lv2',
            'perovskite',
            'battery_lv2',
            'solar_lv3',
          ];
          for (const techId of researchQueue) {
            if (!st.unlockedTechIds.includes(techId) && st.cash >= 1000) {
              g.actions.researchTech(techId);
              break;
            }
          }
        }

        // Estrategia voraz: cubrir noche con batería, aprovechar colinas eólicas, cubrir déficit y montar 1 Centro de I+D
        if (st.batteryCapacityMWh < 55 && st.cash >= 640 && freePlain) {
          g.actions.selectTool(null);
          g.actions.selectTool('battery');
          return g.actions.buildOnTile(freePlain.x, freePlain.y);
        }
        if (freeHill && st.cash >= (hasWindLv2 ? 1370 : 740) && st.lastTickStats.netMW < 22) {
          g.actions.selectTool(null);
          g.actions.selectTool('wind');
          return g.actions.buildOnTile(freeHill.x, freeHill.y);
        }
        if (freeRiver && st.cash >= 1450 && st.lastTickStats.netMW < 16) {
          g.actions.selectTool(null);
          g.actions.selectTool('hydro');
          return g.actions.buildOnTile(freeRiver.x, freeRiver.y);
        }
        if (freePlain && st.cash >= (hasSolarLv2 ? 850 : 460) && st.lastTickStats.netMW < 10) {
          g.actions.selectTool(null);
          g.actions.selectTool('solar');
          return g.actions.buildOnTile(freePlain.x, freePlain.y);
        }
        if (labCount === 0 && freePlain && st.cash >= 1500 && st.totalHours >= 14) {
          g.actions.selectTool(null);
          g.actions.selectTool('research_lab');
          return g.actions.buildOnTile(freePlain.x, freePlain.y);
        }
        // Si ya investigó Nv. 2, reemplazar una planta Nv. 1 antigua construyendo encima
        if (upgradeableTile && st.cash >= 1400 && st.lastTickStats.netMW < 18) {
          g.actions.selectTool(null);
          g.actions.selectTool(upgradeableTile.type);
          return g.actions.buildOnTile(upgradeableTile.x, upgradeableTile.y);
        }
        return false;
      });

      if (acted) {
        if (hoursSinceLastBuy > maxWaitBetweenBuysHours) {
          maxWaitBetweenBuysHours = hoursSinceLastBuy;
        }
        hoursSinceLastBuy = 0;
      }

      if (h === 12 || h === 24 || h === 48 || h === 72 || h === 96) {
        const st = await getState(page);
        assertEstadoSano(st);
        snapshots.push({
          hour: h,
          day: st.day,
          cash: Math.round(st.cash),
          cityLevel: st.cityLevel,
          demandMW: Math.round(st.lastTickStats.demandMW * 10) / 10,
          generationMW: Math.round(st.lastTickStats.generationMW * 10) / 10,
          stability: Math.round(st.stability),
          trust: Math.round(st.trust),
          unlockedTechs: st.unlockedTechIds.length,
        });
      }
    }

    const finalState = await getState(page);
    const report = {
      generatedAt: new Date().toISOString(),
      version: 5,
      difficulty: finalState.difficulty,
      maxWaitBetweenBuysHours,
      finalCityLevel: finalState.cityLevel,
      finalDemandMW: Math.round(finalState.lastTickStats.demandMW),
      finalCash: Math.round(finalState.cash),
      buildingsBuilt: finalState.stats.buildingsBuilt,
      buildingsReplaced: finalState.stats.buildingsReplaced,
      unlockedTechIds: finalState.unlockedTechIds,
      blackouts: finalState.stats.blackouts,
      snapshots,
    };

    const outDir = path.resolve(process.cwd(), 'test-results');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'balance.json'), JSON.stringify(report, null, 2));

    // Hitos alcanzables sin inflación descontrolada: ciudad sube de nivel, investiga tecnologías y no acumula $50k+ gratis
    expect(finalState.cityLevel).toBeGreaterThanOrEqual(2);
    expect(finalState.stats.buildingsBuilt).toBeGreaterThanOrEqual(4);
    expect(finalState.cash).toBeLessThan(25000);
    expect(maxWaitBetweenBuysHours).toBeLessThan(48);
  });
});
