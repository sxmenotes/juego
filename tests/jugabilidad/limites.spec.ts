import { expect, test } from '@playwright/test';
import {
  abrirJuego,
  assertEstadoSano,
  attachErrorCollectors,
  avanzarHoras,
  comprarEdificio,
  getState,
  setState,
} from './helpers';

test.describe('6 & 7. Soft-locks, casos límite, spam, pestañas y misiones', () => {
  let errores: string[] = [];

  test.beforeEach(async ({ page }) => {
    errores = attachErrorCollectors(page);
  });

  test.afterEach(() => {
    expect(errores, 'errores JS en casos límite').toEqual([]);
  });

  test('sin dinero y sin producción, el jugador puede salir mediante Línea de Crédito', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'challenge' });
    await setState(page, { cash: 0, loanDebt: 0 });
    await page.evaluate(() => {
      (window as unknown as { __game: { actions: { demolishTile: (x: number, y: number) => boolean } } }).__game.actions.demolishTile(7, 9);
    });
    await setState(page, { cash: 0 });

    await page.getByTestId('drawer-finance-btn').click();
    await expect(page.getByTestId('take-loan-btn')).toBeEnabled();
    await page.getByTestId('take-loan-btn').click();

    const after = await getState(page);
    expect(after.cash).toBe(2500);
    expect(after.loanDebt).toBe(2500);
  });

  test('cantidades enormes (1e15) no rompen el formato ni producen Infinity/NaN', async ({ page }) => {
    await abrirJuego(page);
    await setState(page, { cash: 1e15 });
    await avanzarHoras(page, 0.5, 2);

    const state = await getState(page);
    assertEstadoSano(state);
    const cashText = await page.getByTestId('topbar-cash').innerText();
    expect(cashText).not.toMatch(/NaN|Infinity|undefined/);
  });

  test('spam de 200 clics rápidos en Racionamiento y cajones no duplica ni rompe contadores', async ({ page }) => {
    await abrirJuego(page);
    const btn = page.getByTestId('toggle-rationing-btn');

    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="toggle-rationing-btn"]') as HTMLButtonElement | null;
      if (!el) throw new Error('Botón no encontrado');
      for (let i = 0; i < 200; i++) el.click();
    });

    await expect(btn).toBeVisible();
    const state = await getState(page);
    assertEstadoSano(state);
    // 200 clics pares dejan racionamiento en false
    expect(state.rationingEnabled).toBe(false);
  });

  test('abrir y cerrar modales/cajones durante producción activa no pausa ni rompe el bucle', async ({ page }) => {
    test.setTimeout(60_000);
    await abrirJuego(page, { difficulty: 'normal', installClock: true });
    await comprarEdificio(page, 'wind', 4, 4);
    await page.evaluate(() => {
      (window as unknown as { __game: { actions: { setSpeed: (s: 0 | 1 | 2 | 4) => void } } }).__game.actions.setSpeed(4);
    });

    await page.getByTestId('drawer-contracts-btn').click();
    await expect(page.getByTestId('side-drawer')).toBeVisible();
    await page.clock.runFor(2_000);

    await page.getByTestId('drawer-tech-btn').click();
    await page.clock.runFor(2_000);

    await page.getByTestId('drawer-finance-btn').click();
    await page.clock.runFor(2_000);
    await page.getByTestId('drawer-finance-btn').click();
    await expect(page.getByTestId('side-drawer')).toBeHidden();

    const state = await getState(page);
    expect(state.totalHours).toBeGreaterThan(2);
    assertEstadoSano(state);
  });

  test('las misiones se completan, otorgan recompensa una sola vez y persisten tras recargar', async ({ page }) => {
    await abrirJuego(page);
    // Misión 1: construir un segundo generador
    await comprarEdificio(page, 'solar', 9, 6);
    const s1 = await getState(page);
    const m1 = s1.missions.find((m) => m.id === 'first_gen');
    expect(m1?.completed).toBe(true);
    expect(m1?.claimed).toBe(false);

    const cashBefore = s1.cash;
    await page.evaluate(() => {
      const g = (window as unknown as { __game: { actions: { claimMission: (id: string) => void; saveGame: () => void } } }).__game;
      g.actions.claimMission('first_gen');
      g.actions.claimMission('first_gen'); // segundo intento no debe duplicar recompensa
      g.actions.saveGame();
    });

    const s2 = await getState(page);
    expect(s2.cash).toBe(cashBefore + (m1?.rewardCash ?? 300));
    expect(s2.missions.find((m) => m.id === 'first_gen')?.claimed).toBe(true);

    await page.reload();
    await page.getByTestId('continue-game-btn').click();
    const s3 = await getState(page);
    expect(s3.missions.find((m) => m.id === 'first_gen')?.claimed).toBe(true);
  });
});
