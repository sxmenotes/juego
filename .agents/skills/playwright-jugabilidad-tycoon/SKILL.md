---
name: playwright-jugabilidad-tycoon
description: Audita la jugabilidad de un juego tycoon/idle para navegador con Playwright. Úsala cuando haya que crear, ejecutar o ampliar tests de economía, progresión, compras, guardado, tiempo del juego, soft-locks y rendimiento durante el juego.
---

# Playwright — Jugabilidad de un juego tycoon

Esta skill genera y ejecuta una suite de tests de **jugabilidad** (no solo de que la página cargue). Complementa la plantilla de QA existente (funcional, consola, performance, visual, accesibilidad, animaciones) y se agrega como `tests/jugabilidad.spec.ts` (o dividida en `tests/jugabilidad/*.spec.ts` si crece).

## Regla principal: detectar, no preguntar

Antes de escribir tests, inspecciona el código del proyecto y detecta por tu cuenta:

- Dónde vive el **estado del juego** (objeto global, store, clase `Game`, variables sueltas) y qué campos tiene: dinero, ingresos por segundo, recursos, nivel, edificios/empleados/mejoras, prestigio, etc.
- Cómo corre el **bucle del juego**: `setInterval`, `requestAnimationFrame`, delta time, ticks fijos.
- Cómo se **guarda y carga**: `localStorage`, `IndexedDB`, backend. Clave y formato.
- Qué **acciones** tiene el jugador: comprar, mejorar, vender, contratar, desbloquear, prestigiar, clic manual.
- Los **selectores** de botones, contadores y paneles. Prefiere `data-testid`. Si no existen, propón agregarlos (mínimo cambio) en vez de usar selectores frágiles por texto o clase.
- Fórmulas de **costos y producción** (crecimiento exponencial, multiplicadores) para validar el balance.

Luego muestra un resumen corto de lo detectado y genera los tests basados en eso. No pidas selectores manualmente salvo que el código sea ambiguo.

## Preparación del juego para ser testeable

Si el juego no expone su estado, agrega un hook mínimo solo en modo test o desarrollo:

```js
// En el código del juego
if (new URLSearchParams(location.search).has('test') || import.meta.env?.DEV) {
  window.__game = {
    getState: () => structuredClone(state),
    setState: (patch) => Object.assign(state, patch),
    tick: (n = 1) => { for (let i = 0; i < n; i++) update(1000 / 60); },
    seed: (s) => setSeed(s),
  };
}
```

- Si el juego usa aleatoriedad (eventos, clientes, precios), permite **fijar una semilla** para que los tests sean reproducibles.
- Nunca dejes este hook activo en producción sin la bandera de test.

## Configuración base

- Usa el `playwright.config.ts` ya existente. Para estos tests basta con Desktop Chrome y un móvil (Pixel 7); no los corras en todos los navegadores salvo en la corrida final.
- Timeout generoso para tests largos: `test.setTimeout(120_000)` en los de simulación.
- Siempre captura errores de consola y de página en cada test:

```ts
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  await page.goto('/?test');
});
test.afterEach(() => expect(errores, 'errores JS durante el juego').toEqual([]));
```

## Control del tiempo (clave en un tycoon)

Usa la API de reloj de Playwright en vez de esperar tiempo real:

```ts
await page.clock.install({ time: new Date('2026-01-01T10:00:00') });
await page.goto('/?test');
await page.clock.runFor(60_000);      // simula 1 minuto de juego ejecutando timers
await page.clock.fastForward(3_600_000); // salta 1 hora (simula tiempo offline)
```

- `runFor` para producción activa (dispara timers y frames).
- `fastForward` para **progreso offline** y cierre/reapertura de la pestaña.
- Si el juego usa `performance.now()` o `Date.now()`, el reloj falso los cubre.

## Suites de tests a generar

### 1. Arranque y estado inicial
- El juego carga sin errores y muestra los valores iniciales esperados.
- No hay `NaN`, `undefined`, `null` ni `Infinity` visibles en ningún contador.
- El tutorial o la primera acción disponible es alcanzable.

### 2. Economía e invariantes
Después de cada acción y cada avance de tiempo, verifica:
- El dinero y los recursos **nunca son negativos**, `NaN` ni `Infinity`.
- La UI coincide con el estado interno (lo mostrado = `getState()` con el formato esperado).
- Comprar resta exactamente el costo; vender/reembolsar suma lo correcto.
- La producción por segundo coincide con lo calculado: tras `runFor(10_000)`, el aumento ≈ `ingresoPorSegundo * 10` (tolerancia pequeña).
- Los multiplicadores se aplican una sola vez (no se duplican al recargar o al comprar dos veces).

### 3. Compras y mejoras
- Un botón está **deshabilitado** cuando no alcanza el dinero y se habilita justo al alcanzarlo.
- Intentar comprar sin fondos no cambia el estado (ni con doble clic rápido ni con Enter/Espacio).
- Cada mejora/edificio es comprable al menos una vez con el dinero esperado y su efecto se refleja.
- Los costos crecen según la fórmula detectada (verifica 5 a 10 compras consecutivas).
- Compras en lote (x10, x100, máximo) cuestan lo mismo que comprar una por una.
- Los desbloqueos aparecen en el momento correcto y no antes.

### 4. Progresión y balance (simulación de bot)
Escribe un bot simple que juegue con una estrategia voraz (compra siempre lo más barato o lo de mejor retorno) usando `page.clock`:

- Simula 10 min, 1 h y 8 h de juego y registra el dinero y los hitos alcanzados.
- Verifica que **cada hito del juego es alcanzable** (no hay muros donde el progreso se detiene).
- Detecta **tiempos de espera excesivos** entre compras (por ejemplo, más de N minutos sin nada comprable) y repórtalos como advertencia con los números.
- Detecta **estrategias rotas**: una mejora que da retorno absurdamente superior al resto.
- Guarda los resultados en `test-results/balance.json` para comparar entre versiones.

### 5. Guardado y carga
- Guardar, recargar la página y verificar que el estado es idéntico.
- Guardado automático: tras avanzar el reloj, el estado persistido se actualiza.
- **Progreso offline**: guardar, avanzar el reloj (`fastForward`), recargar; las ganancias offline son correctas y respetan el tope si existe.
- Partida corrupta o vacía en `localStorage`: el juego no se rompe y ofrece partida nueva.
- Versión antigua del guardado: migra o falla de forma controlada.
- Reiniciar partida / prestigio deja el estado como se espera y conserva lo que debe conservar.

### 6. Soft-locks y casos límite
- Estado sin dinero y sin producción: ¿el jugador puede salir? (clic manual, ingreso mínimo, etc.).
- Cantidades enormes: inyecta con `setState` valores como `1e15`, `1e100`, `1e308` y verifica que el formato de números no se rompe y no hay `Infinity`.
- Spam de clics: 200 clics rápidos no rompen contadores ni duplican compras.
- Cambiar de pestaña (visibilidad oculta/visible) no genera saltos de tiempo erróneos ni ganancias duplicadas.
- Abrir y cerrar modales y paneles durante producción no pausa ni rompe el bucle.

### 7. Eventos, aleatoriedad y misiones (si existen)
- Con semilla fija, el mismo flujo produce siempre el mismo resultado.
- Los eventos aleatorios se disparan en el rango esperado y pueden resolverse.
- Las misiones/logros se completan, otorgan su recompensa una sola vez y persisten tras recargar.

### 8. Rendimiento durante el juego
- Con muchas entidades (inyecta cientos de edificios/empleados), medir FPS con `requestAnimationFrame` durante 5 s y exigir un mínimo (por ejemplo ≥ 30 FPS en escritorio, ≥ 20 en móvil emulado).
- **Soak test**: simular 1 h de juego y verificar que la memoria no crece sin control (compara `performance.memory` si está disponible) y que el bucle sigue funcionando.
- Sin tareas largas bloqueando el hilo principal (>200 ms) durante el juego normal.

### 9. Juego en móvil y táctil
- Con el proyecto Pixel 7: los botones principales son tocables (tamaño mínimo ~44 px), no se solapan y no requieren hover.
- Los gestos o clics funcionan con `tap()`.
- El layout no corta contadores ni botones de compra en pantallas pequeñas.

### 10. Interfaz y accesibilidad del juego
- Los botones de compra tienen nombre accesible y estado (`disabled`/`aria-disabled`) coherente.
- Los números grandes tienen formato legible (K, M, B o notación científica) y consistente entre pantallas.
- Se puede jugar lo esencial con teclado.

## Estructura de salida

```
tests/
  jugabilidad/
    helpers.ts          // abrirJuego(), getState(), comprar(), avanzar(ms), bot voraz
    economia.spec.ts
    compras.spec.ts
    progresion.spec.ts
    guardado.spec.ts
    limites.spec.ts
    rendimiento-juego.spec.ts
test-results/
  balance.json
```

Reglas para escribir los tests:
- Los **helpers** concentran los selectores y el acceso al estado; si el juego cambia, se corrige en un solo lugar.
- Un test = una cosa. Nombres en español que describan la regla (`"no permite comprar sin fondos"`).
- Evita `waitForTimeout` con tiempo real; usa el reloj de Playwright o `expect.poll`.
- Para comparar números decimales usa tolerancias (`toBeCloseTo`), no igualdad exacta.
- Los tests de balance **no deben fallar por opinión**: usan umbrales configurables al inicio del archivo y reportan advertencias claras.

## Cómo ejecutar

```bash
npx playwright test tests/jugabilidad --project="Desktop Chrome"
npx playwright test tests/jugabilidad --project="Mobile Pixel 7"
npx playwright show-report
```

## Informe final

Al terminar, entrega un resumen corto con:
- Qué detectaste del juego (estado, bucle, guardado, acciones).
- Qué pasó y qué falló, con el valor real vs el esperado.
- Hallazgos de balance (hitos tardíos, mejoras desbalanceadas) con números.
- Cambios mínimos que hiciste al código (hook de test, `data-testid`) para que los tests funcionen.
- Qué quedó sin cubrir y por qué.

No corrijas la lógica del juego por tu cuenta si un test falla: reporta el fallo y propone el arreglo.
