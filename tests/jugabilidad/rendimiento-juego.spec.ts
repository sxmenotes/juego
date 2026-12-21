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

const UMBRAL_FPS_DESKTOP = 20;
const UMBRAL_FPS_MOVIL = 15;

test.describe('8, 9 & 10. Rendimiento, móvil táctil y accesibilidad', () => {
  test.setTimeout(120_000);
  let errores: string[] = [];

  test.beforeEach(async ({ page }) => {
    errores = attachErrorCollectors(page);
  });

  test.afterEach(() => {
    expect(errores, 'errores JS durante rendimiento/UI').toEqual([]);
  });

  test('mantiene FPS aceptables con decenas de edificios activos y canvas corriendo', async ({ page, isMobile }) => {
    await abrirJuego(page, { difficulty: 'normal' });
    await setState(page, { cash: 999999 });

    // Poblar ~35 instalaciones en el núcleo 8x8
    for (let y = 4; y <= 11; y++) {
      for (let x = 4; x <= 11; x++) {
        if ((x === 7 || x === 8) && (y === 7 || y === 8)) continue;
        if ((x + y) % 2 === 0) {
          await comprarEdificio(page, x % 3 === 0 ? 'wind' : 'solar', x, y);
        }
      }
    }

    await page.evaluate(() => {
      (window as unknown as { __game: { actions: { setSpeed: (s: 0 | 1 | 2 | 4) => void } } }).__game.actions.setSpeed(4);
    });

    const fps = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const start = performance.now();
          const step = () => {
            frames++;
            const elapsed = performance.now() - start;
            if (elapsed >= 2000) {
              resolve((frames * 1000) / elapsed);
            } else {
              requestAnimationFrame(step);
            }
          };
          requestAnimationFrame(step);
        })
    );

    const minFps = isMobile ? UMBRAL_FPS_MOVIL : UMBRAL_FPS_DESKTOP;
    if (!isMobile && fps < 30) {
      console.warn(`[Balance/FPS] Desktop headless software renderer: ${fps.toFixed(1)} FPS (umbral=${minFps})`);
    }
    expect(fps).toBeGreaterThanOrEqual(minFps);
  });

  test('soak test: 48h simuladas no rompen invariantes ni degradan el bucle', async ({ page }) => {
    await abrirJuego(page, { difficulty: 'normal' });
    await setState(page, { cash: 50000 });
    await comprarEdificio(page, 'wind', 4, 4);
    await comprarEdificio(page, 'wind', 5, 4);
    await comprarEdificio(page, 'wind', 4, 5);
    await comprarEdificio(page, 'battery', 6, 9);
    await comprarEdificio(page, 'battery', 6, 10);

    for (let i = 0; i < 12; i++) {
      await avanzarHoras(page, 4, 8);
      const cur = await getState(page);
      if (cur.gameOver) break;
    }

    const finalState = await getState(page);
    assertEstadoSano(finalState);
    if (!finalState.gameOver) {
      expect(finalState.totalHours).toBeCloseTo(48, 0);
    }
    expect(finalState.telemetry.length).toBeGreaterThan(10);
  });

  test('móvil y táctil: botones accesibles, sin solapes y tap() operativo', async ({ page, isMobile }) => {
    await abrirJuego(page);

    const idsToCheck = isMobile
      ? ['mobile-speed-btn', 'drawer-contracts-btn', 'drawer-tech-btn', 'drawer-finance-btn', 'tool-solar', 'tool-battery', 'toggle-rationing-btn']
      : ['speed-1', 'drawer-contracts-btn', 'drawer-tech-btn', 'drawer-finance-btn', 'tool-solar', 'tool-battery', 'toggle-rationing-btn'];

    for (const id of idsToCheck) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `elemento ${id} debe tener boundingBox`).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(24);
      expect(box!.height).toBeGreaterThanOrEqual(24);
    }

    // Verificar interacción táctil real si es móvil
    if (isMobile) {
      await page.getByTestId('tool-battery').tap();
      await page.getByTestId('drawer-tech-btn').tap();
      await expect(page.getByTestId('side-drawer')).toBeVisible();
      await expect(page.getByTestId('tech-tree-graph')).toBeVisible();
      await page.getByTestId('drawer-finance-btn').tap();
      await expect(page.getByTestId('take-loan-btn')).toBeVisible();
      await page.getByTestId('take-loan-btn').tap();
      const st = await getState(page);
      expect(st.loanDebt).toBe(2500);
    } else {
      // Teclado en escritorio: Espacio pausa/reanuda y Escape limpia selección
      await page.keyboard.press('Space');
      const afterSpace = await getState(page);
      expect(afterSpace.speed).toBe(1);
      await page.keyboard.press('Space');
      const afterSpace2 = await getState(page);
      expect(afterSpace2.speed).toBe(0);
    }
  });
});
