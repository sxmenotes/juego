import { expect, test } from '@playwright/test';
import {
  abrirJuego,
  assertEstadoSano,
  attachErrorCollectors,
  avanzarHoras,
  comprarEdificio,
  getState,
  SAVE_KEY,
  setState,
} from './helpers';

test.describe('5. Guardado, carga, autoguardado y migración', () => {
  let errores: string[] = [];

  test.beforeEach(async ({ page }) => {
    errores = attachErrorCollectors(page);
  });

  test.afterEach(() => {
    expect(errores, 'errores JS durante guardado').toEqual([]);
  });

  test('guardar, recargar la página y continuar conserva el estado exacto', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });
    await comprarEdificio(page, 'wind', 4, 4);
    await avanzarHoras(page, 4, 8);

    const before = await getState(page);
    await page.evaluate(() => {
      (window as unknown as { __game: { actions: { saveGame: () => void } } }).__game.actions.saveGame();
    });

    await page.reload();
    await expect(page.getByTestId('continue-game-btn')).toBeVisible();
    await page.getByTestId('continue-game-btn').click();
    await expect(page.getByTestId('welcome-modal')).toBeHidden();

    const after = await getState(page);
    expect(after.day).toBe(before.day);
    expect(Math.floor(after.cash)).toBe(Math.floor(before.cash));
    expect(after.grid[4][4].building?.type).toBe('wind');
    expect(after.difficulty).toBe('challenge');
  });

  test('el autoguardado actualiza localStorage tras avanzar el reloj', async ({ page }) => {
    test.setTimeout(60_000);
    await abrirJuego(page, { difficulty: 'normal', installClock: true });
    await page.evaluate(() => {
      (window as unknown as { __game: { actions: { setSpeed: (s: 0 | 1 | 2 | 4) => void } } }).__game.actions.setSpeed(4);
    });

    // Avanzar más de 15 segundos de reloj falso para disparar auto-save
    await page.clock.runFor(16_500);

    const savedRaw = await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
    expect(savedRaw).not.toBeNull();
    const parsed = JSON.parse(savedRaw!);
    expect(parsed.totalHours).toBeGreaterThan(0);
  });

  test('partida corrupta o versión antigua en localStorage no rompe el juego', async ({ page }) => {
    await page.goto('/?test');
    await page.evaluate((k) => localStorage.setItem(k, '{corrupto_json!!!'), SAVE_KEY);
    await page.reload();

    // Debe mostrar WelcomeModal sano sin explotar
    await expect(page.getByTestId('welcome-modal')).toBeVisible();
    await page.getByTestId('continue-game-btn').click();
    await expect(page.getByTestId('welcome-modal')).toBeHidden();
    const state = await getState(page);
    assertEstadoSano(state);

    // Probar también versión antigua (v1 de 10x10) -> rechaza limpio e inicia v5
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, grid: [], cash: 999, day: 2, hourOfDay: 12 })), SAVE_KEY);
    await page.reload();
    await page.getByTestId('continue-game-btn').click();
    const migrated = await getState(page);
    expect(migrated.version).toBe(5);
    expect(migrated.grid.length).toBe(16);
  });

  test('reiniciar partida deja el estado limpio conservando la dificultad elegida', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'extreme' });
    await setState(page, { cash: 9999, day: 5 });

    await page.evaluate(() => {
      (window as unknown as { __game: { actions: { resetGame: () => void } } }).__game.actions.resetGame();
    });

    const reset = await getState(page);
    expect(reset.day).toBe(1);
    expect(reset.cash).toBe(2100);
    expect(reset.difficulty).toBe('extreme');
  });
});
