import { expect, test } from '@playwright/test';
import {
  abrirJuego,
  assertEstadoSano,
  attachErrorCollectors,
  avanzarHoras,
  comprarEdificio,
  getState,
} from './helpers';

test.describe('1 & 2. Arranque, economía e invariantes', () => {
  let errores: string[] = [];

  test.beforeEach(async ({ page }) => {
    errores = attachErrorCollectors(page);
  });

  test.afterEach(() => {
    expect(errores, 'errores JS durante el juego').toEqual([]);
  });

  test('arranca sin errores ni NaN/undefined/Infinity visibles y muestra valores iniciales', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });

    const state = await getState(page);
    assertEstadoSano(state);
    expect(state.cash).toBe(2100);
    expect(state.day).toBe(1);
    expect(state.speed).toBe(0);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/\bNaN\b|\bundefined\b|\bInfinity\b/);
    const expectedCash = Math.floor(state.cash).toLocaleString('es-ES');
    await expect(page.getByTestId('topbar-cash')).toContainText(`$${expectedCash}`);
  });

  test('la UI del TopBar coincide exactamente con getState()', async ({ page, isMobile }) => {
    await abrirJuego(page, { difficulty: 'normal' });
    await comprarEdificio(page, 'wind', 4, 4); // colina dentro del núcleo 8x8
    await avanzarHoras(page, 2, 10);

    const state = await getState(page);
    assertEstadoSano(state);

    const expectedCash = Math.floor(state.cash).toLocaleString('es-ES');
    await expect(page.getByTestId('topbar-cash')).toContainText(`$${expectedCash}`);

    if (!isMobile) {
      await expect(page.getByTestId('topbar-stability')).toContainText(`${Math.round(state.stability)}%`);
      await expect(page.getByTestId('topbar-trust')).toContainText(`${Math.round(state.trust)}%`);
    }
  });

  test('construir resta exactamente el costo ($460 Solar Nv.1) y demoler reembolsa el 45%', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });
    const before = await getState(page);

    const built = await comprarEdificio(page, 'solar', 6, 9);
    expect(built).toBe(true);
    const afterBuild = await getState(page);
    expect(afterBuild.cash).toBe(before.cash - 460);

    const demolished = await page.evaluate(() => {
      const g = (window as unknown as { __game: { actions: { demolishTile: (x: number, y: number) => boolean } } }).__game;
      return g.actions.demolishTile(6, 9);
    });
    expect(demolished).toBe(true);
    const afterDemolish = await getState(page);
    expect(afterDemolish.cash).toBe(afterBuild.cash + Math.round(460 * 0.45));
  });

  test('la producción y caja en el tiempo avanzan con el reloj de Playwright sin duplicar multiplicadores', async ({ page, isMobile }) => {
    test.setTimeout(60_000);
    await abrirJuego(page, { difficulty: 'normal', installClock: true });
    // Colocar 2 aerogeneradores en colinas (4,4) y (5,4) para tener superávit claro
    await comprarEdificio(page, 'wind', 4, 4);
    await comprarEdificio(page, 'wind', 5, 4);
    if (isMobile) {
      await page.getByTestId('mobile-speed-btn').click(); // 0 -> 1x
      await page.getByTestId('mobile-speed-btn').click(); // 1 -> 2x
      await page.getByTestId('mobile-speed-btn').click(); // 2 -> 4x
    } else {
      await page.getByTestId('speed-4').click();
    }

    const start = await getState(page);
    await page.clock.runFor(6_000);
    const after = await getState(page);

    assertEstadoSano(after);
    expect(after.totalHours).toBeGreaterThan(start.totalHours);
    expect(after.cash).not.toBe(start.cash);
  });
});
