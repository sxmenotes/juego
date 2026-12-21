import { expect, test } from '@playwright/test';
import {
  abrirJuego,
  assertEstadoSano,
  attachErrorCollectors,
  comprarEdificio,
  getState,
  setState,
} from './helpers';

test.describe('3. Compras, investigación de niveles 1-3, reemplazo al construir encima y parcelas', () => {
  let errores: string[] = [];

  test.beforeEach(async ({ page }) => {
    errores = attachErrorCollectors(page);
  });

  test.afterEach(() => {
    expect(errores, 'errores JS durante compras').toEqual([]);
  });

  test('no permite construir sin fondos suficientes aunque se intente varias veces', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });
    await setState(page, { cash: 100 });

    const before = await getState(page);
    const ok1 = await comprarEdificio(page, 'solar', 9, 6);
    const ok2 = await comprarEdificio(page, 'wind', 4, 4);
    const after = await getState(page);

    expect(ok1).toBe(false);
    expect(ok2).toBe(false);
    expect(after.cash).toBe(before.cash);
    expect(after.grid[6][9].building).toBeNull();
  });

  test('investigar Nv.2 y Nv.3 hace que las nuevas plantas nazcan en ese nivel mientras las ya construidas conservan su nivel original', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });
    await setState(page, { cash: 12000 });

    // Construir Solar en (6,9) antes de investigar -> nace en Nivel 1 ($460)
    const builtLv1 = await comprarEdificio(page, 'solar', 6, 9);
    expect(builtLv1).toBe(true);
    const s1 = await getState(page);
    expect(s1.grid[9][6].building?.level).toBe(1);
    expect(s1.cash).toBe(12000 - 460);

    // Desbloquear solar_lv2 -> los nuevos Solares nacen en Nivel 2 ($850), pero el de (6,9) y el inicial (7,9) se quedan en Nivel 1
    await setState(page, { unlockedTechIds: ['solar_lv2'] });
    const builtLv2 = await comprarEdificio(page, 'solar', 8, 9);
    expect(builtLv2).toBe(true);
    const s2 = await getState(page);
    expect(s2.grid[9][8].building?.level).toBe(2);
    expect(s2.grid[9][6].building?.level).toBe(1); // conserva Nv. 1!
    expect(s2.grid[9][7].building?.level).toBe(1); // conserva Nv. 1!
    expect(s2.cash).toBe(s1.cash - 850);

    // Desbloquear solar_lv3 -> los nuevos Solares nacen en Nivel 3 ($1430), mientras Nv.1 y Nv.2 previos se mantienen intactos
    await setState(page, { unlockedTechIds: ['solar_lv2', 'solar_lv3'] });
    const builtLv3 = await comprarEdificio(page, 'solar', 6, 10);
    expect(builtLv3).toBe(true);
    const s3 = await getState(page);
    expect(s3.grid[10][6].building?.level).toBe(3);
    expect(s3.grid[9][8].building?.level).toBe(2);
    expect(s3.grid[9][6].building?.level).toBe(1);
    expect(s3.cash).toBe(s2.cash - 1430);
  });

  test('construir encima de algo ya construido destruye lo anterior (reembolsando 45%) y coloca el reemplazo', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });
    await setState(page, { cash: 5000 });

    // (7,9) tiene el Solar Nv. 1 inicial ($460, reembolso 45% = $207)
    // Intentar construir exactamente lo mismo (Solar Nv. 1) encima es rechazado sin gastar dinero
    const sameAttempt = await comprarEdificio(page, 'solar', 7, 9);
    expect(sameAttempt).toBe(false);
    const afterSame = await getState(page);
    expect(afterSame.cash).toBe(5000);

    // Construir Eólica Nv. 1 ($740) encima de Solar Nv. 1 ($207 reembolso) -> reemplaza por costo neto $533
    const replacedByWind = await comprarEdificio(page, 'wind', 7, 9);
    expect(replacedByWind).toBe(true);
    const afterWind = await getState(page);
    expect(afterWind.grid[9][7].building?.type).toBe('wind');
    expect(afterWind.grid[9][7].building?.level).toBe(1);
    expect(afterWind.cash).toBe(5000 - (740 - Math.round(460 * 0.45)));
    expect(afterWind.stats.buildingsReplaced).toBe(1);

    // Si desbloqueamos wind_lv2 ($1370), construir Eólica encima de Eólica Nv. 1 la reemplaza por Eólica Nv. 2
    await setState(page, { unlockedTechIds: ['wind_lv2'] });
    const replacedByWindLv2 = await comprarEdificio(page, 'wind', 7, 9);
    expect(replacedByWindLv2).toBe(true);
    const afterWindLv2 = await getState(page);
    expect(afterWindLv2.grid[9][7].building?.type).toBe('wind');
    expect(afterWindLv2.grid[9][7].building?.level).toBe(2);
    expect(afterWindLv2.stats.buildingsReplaced).toBe(2);
  });

  test('los edificios bloqueados por I+D tienen aria-disabled, abren su ruta en el Árbol al pulsarlos y Fusión se puede desbloquear y construir', async ({ page }) => {
    await abrirJuego(page);
    await expect(page.getByTestId('tool-geothermal')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('tool-fusion')).toHaveAttribute('aria-disabled', 'true');

    const okGeo = await comprarEdificio(page, 'geothermal', 6, 9);
    expect(okGeo).toBe(false);

    // Al hacer clic real sobre Fusión bloqueada (aria-disabled="true"), abre el cajón de I+D resaltando la ruta a Fusión Tokamak
    await page.getByTestId('tool-fusion').click({ force: true });
    await expect(page.getByTestId('side-drawer')).toBeVisible();
    await expect(page.getByTestId('tech-tree-graph')).toContainText('Ruta resaltada hacia Fusión Tokamak');

    // Completar las dos ramas convergentes (Generación + Superconductores HVDC) habilita investigar y construir Fusión
    await setState(page, {
      cash: 40000,
      unlockedTechIds: [
        'perovskite',
        'floating_solar',
        'geo_lv1',
        'aero_blades',
        'solid_state',
        'hv_inverters',
        'fusion_lv1',
      ],
    });
    await expect(page.getByTestId('tool-fusion')).toHaveAttribute('aria-disabled', 'false');
    const builtFusion = await comprarEdificio(page, 'fusion', 6, 9);
    expect(builtFusion).toBe(true);
    const st = await getState(page);
    expect(st.grid[9][6].building?.type).toBe('fusion');
    expect(st.grid[9][6].building?.level).toBe(1);
  });

  test('comprar parcela 4x4 adyacente habilita construcción y bloquea parcelas no adyacentes', async ({ page }) => {
    await abrirJuego(page);
    await setState(page, { cash: 5000 });

    // Parcela diagonal (0,0) no adyacente -> rechazada
    const diag = await page.evaluate(() =>
      (window as unknown as { __game: { actions: { buyParcel: (px: number, py: number) => boolean } } }).__game.actions.buyParcel(0, 0)
    );
    expect(diag).toBe(false);

    // Parcela adyacente (0,1) -> permitida ($1300)
    const adj = await page.evaluate(() =>
      (window as unknown as { __game: { actions: { buyParcel: (px: number, py: number) => boolean } } }).__game.actions.buyParcel(0, 1)
    );
    expect(adj).toBe(true);

    const state = await getState(page);
    assertEstadoSano(state);
    expect(state.parcelsBought).toBe(1);
    expect(state.grid[4][0].owned).toBe(true);
    expect(state.cash).toBe(5000 - 1300);
  });

  test('árbol I+D claro por niveles sin bloqueos excluyentes + Bots de Mantenimiento y crecimiento continuo de ciudad', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'normal' });
    await page.getByTestId('drawer-tech-btn').click();
    await expect(page.getByTestId('tech-tree-graph')).toBeVisible();
    // Verifica que existan los conectores SVG del árbol de 4 ramas + nodos de ingeniería + niveles de plantas
    const svgPaths = await page.locator('[data-testid="tech-tree-graph"] svg path').count();
    expect(svgPaths).toBeGreaterThanOrEqual(12);
    await expect(page.getByTestId('tech-node-fusion_lv1')).toBeVisible();
    await expect(page.getByTestId('tech-node-hv_inverters')).toBeVisible();
    await expect(page.getByTestId('tech-node-solar_lv2')).toBeVisible();
    await expect(page.getByTestId('tech-node-solar_lv3')).toBeVisible();
    await expect(page.getByTestId('tech-node-auto_repair_bots')).toBeVisible();

    // Desbloquear Bots de Mantenimiento y dañar una planta para verificar auto-reparación
    await setState(page, {
      unlockedTechIds: ['auto_repair_bots'],
      stability: 82,
    });
    await page.evaluate(() => {
      const g = (window as unknown as { __game: { getState: () => ReturnType<typeof import('../../src/engine/simulation').createInitialState>; setState: (p: Record<string, unknown>) => void } }).__game;
      const st = g.getState();
      st.grid[9][7].building!.condition = 55;
      g.setState({ grid: st.grid });
    });

    const beforeTick = await getState(page);
    await page.evaluate(() => {
      (window as unknown as { __game: { tick: (h: number, s: number) => void } }).__game.tick(2, 8);
    });
    const afterTick = await getState(page);

    // Los bots repararon automáticamente la planta sin intervención manual
    expect(afterTick.grid[9][7].building!.condition).toBeGreaterThan(80);
    // La ciudad progresó en XP incluso con estabilidad en 82% (no se estanca)
    expect(afterTick.cityXP + (afterTick.cityLevel > beforeTick.cityLevel ? 65 : 0)).toBeGreaterThan(
      beforeTick.cityXP
    );
  });
});
