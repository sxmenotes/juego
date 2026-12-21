import React, { useEffect, useRef } from 'react';
import { Crosshair, Minus, Plus } from 'lucide-react';
import { BUILDING_ORDER, WEATHERS } from '../data/buildings';
import { canBuildOnTile, canBuyParcel, getSolarCurve } from '../engine/simulation';
import { getTileSynergies } from '../engine/synergies';
import { useGameStore } from '../store/useGameStore';
import { GRID_SIZE, GridCoord, PARCEL_SIZE } from '../types/game';
import { drawBuilding, drawTerrainTile } from './drawBuildings';
import {
  drawCrisisAreaOverlay,
  drawFloatingTexts,
  drawParcelHoverOverlay,
  drawPowerLines,
  drawSkyBackdrop,
  drawSynergyBadge,
  drawSynergyLinks,
  drawTileHighlight,
  drawWeatherOverlay,
  getNightFactor,
} from './drawEffects';
import {
  HALF_H,
  getTerrainElevation,
  gridToScreen,
  screenToGrid,
} from './isoMath';

export const GridCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef({
    panX: 0,
    panY: 0,
    zoom: 1.0,
    isDragging: false,
    dragMoved: false,
    startX: 0,
    startY: 0,
    lastMouseX: 0,
    lastMouseY: 0,
    pinchStartDist: 0,
    pinchStartZoom: 1.0,
    wasPinching: false,
  });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const hoverRef = useRef<GridCoord | null>(null);
  const sizeRef = useRef({ w: window.innerWidth, h: window.innerHeight });

  const computeOrigin = () => {
    const { w, h } = sizeRef.current;
    const cam = cameraRef.current;
    const isMobile = w < 640;
    const originX = w / 2 + cam.panX;
    const originY = h / 2 - GRID_SIZE * HALF_H * cam.zoom + (isMobile ? 42 : 28) + cam.panY;
    return { originX, originY };
  };

  const resetCamera = () => {
    cameraRef.current.panX = 0;
    cameraRef.current.panY = 0;
    const { w, h } = sizeRef.current;
    const isMobile = w < 640;
    // Frame the starting owned 8x8 cleanly on both desktop and narrow portrait phones
    const fitW = (w - (isMobile ? 16 : 48)) / (isMobile ? 760 : 1180);
    const fitH = (h - (isMobile ? 250 : 220)) / 640;
    cameraRef.current.zoom = Math.max(0.45, Math.min(0.95, Math.min(fitW, fitH)));
  };

  const adjustZoom = (delta: number) => {
    cameraRef.current.zoom = Math.max(0.38, Math.min(1.5, cameraRef.current.zoom + delta));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const store = useGameStore.getState();

      if (e.code === 'Space') {
        e.preventDefault();
        store.setSpeed(store.game.speed === 0 ? 1 : 0);
      } else if (e.key === 'Escape') {
        store.selectTool(null);
        store.selectTile(null);
        store.setActiveDrawer(null);
      } else if (e.key === 'd' || e.key === 'D') {
        store.selectTool('demolish');
      } else {
        const idx = parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < BUILDING_ORDER.length) {
          store.selectTool(BUILDING_ORDER[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Main render + simulation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const updateSize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const maxDpr = w < 768 ? 1.35 : 1.75;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sizeRef.current = { w, h };
    };

    updateSize();
    resetCamera();

    const ro = new ResizeObserver(updateSize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let rafId = 0;
    let lastFrameMs = performance.now();
    let simAccSec = 0;

    const render = (nowMs: number) => {
      const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      // Decouple heavy Zustand/React DOM updates (~12.5 Hz) from smooth 60 FPS Canvas rendering
      simAccSec += dtSec;
      if (simAccSec >= 0.08) {
        useGameStore.getState().tick(simAccSec);
        simAccSec = 0;
      }

      const game = useGameStore.getState().game;
      const { selectedTool, selectedTile, floatingTexts } = useGameStore.getState();
      const { w, h } = sizeRef.current;
      const zoom = cameraRef.current.zoom;
      const { originX, originY } = computeOrigin();
      const timeSec = nowMs / 1000;

      const nightFactor = getNightFactor(game.hourOfDay);
      const weatherMeta = WEATHERS[game.weather];
      const solarFactor = getSolarCurve(game.hourOfDay) * weatherMeta.solarMult;
      const batterySoC =
        game.batteryCapacityMWh > 0 ? game.batteryChargeMWh / game.batteryCapacityMWh : 0;

      // 1. Sky backdrop
      drawSkyBackdrop(ctx, w, h, game.hourOfDay, game.weather);

      // 2. Render isometric grid back-to-front
      const hover = hoverRef.current;

      // Compute preview synergies once if hovering with a build tool
      let previewSynergy: ReturnType<typeof getTileSynergies> | null = null;
      let previewCheck: ReturnType<typeof canBuildOnTile> | null = null;
      if (hover && selectedTool && selectedTool !== 'demolish') {
        previewCheck = canBuildOnTile(game, hover.x, hover.y, selectedTool);
        previewSynergy = getTileSynergies(
          game.grid,
          hover.x,
          hover.y,
          selectedTool,
          game.unlockedTechIds
        );
      }

      for (let sum = 0; sum < GRID_SIZE * 2 - 1; sum++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const y = sum - x;
          if (y < 0 || y >= GRID_SIZE) continue;
          const tile = game.grid[y][x];
          const pos = gridToScreen(x, y, originX, originY, zoom);
          if (
            pos.sx < -100 * zoom ||
            pos.sx > w + 100 * zoom ||
            pos.sy < -100 * zoom ||
            pos.sy > h + 130 * zoom
          ) {
            continue;
          }
          const { topX, topY } = drawTerrainTile(
            ctx,
            tile,
            pos.sx,
            pos.sy,
            zoom,
            timeSec,
            nightFactor,
            game.stability,
            game.cityLevel,
            game.rationingEnabled
          );

          // Highlight selected tile
          if (selectedTile && selectedTile.x === x && selectedTile.y === y) {
            drawTileHighlight(ctx, topX, topY, zoom, '#22d3ee', 2.4);
          }

          // Hover highlight
          const isHovered = hover && hover.x === x && hover.y === y;
          if (isHovered) {
            if (selectedTool === 'demolish') {
              drawTileHighlight(ctx, topX, topY, zoom, '#f43f5e', 2.4);
            } else if (selectedTool) {
              drawTileHighlight(
                ctx,
                topX,
                topY,
                zoom,
                previewCheck?.ok ? '#34d399' : '#f43f5e',
                2.2
              );
            } else {
              drawTileHighlight(ctx, topX, topY, zoom, 'rgba(226, 232, 240, 0.55)', 1.5);
            }
          }

          // Existing building (or Ghost replacement preview when hovering with a build tool!)
          if (isHovered && selectedTool && selectedTool !== 'demolish' && tile.owned) {
            drawBuilding(
              ctx,
              {
                id: 'ghost',
                type: selectedTool,
                level: previewCheck?.targetLevel ?? 1,
                builtAtHour: 0,
              },
              topX,
              topY,
              zoom,
              {
                timeSec,
                nightFactor,
                windSpeedFactor: weatherMeta.windMult,
                batterySoC,
                stability: game.stability,
                solarFactor,
                isGhost: true,
                ghostValid: Boolean(previewCheck?.ok),
              }
            );
          } else if (tile.building) {
            drawBuilding(ctx, tile.building, topX, topY, zoom, {
              timeSec,
              nightFactor,
              windSpeedFactor: weatherMeta.windMult,
              batterySoC,
              stability: game.stability,
              solarFactor,
            });
          }
        }
      }

      // 3. Localized crisis area overlay + Flowing neon power lines
      drawCrisisAreaOverlay(ctx, game.activeCrisis, game.grid, originX, originY, zoom, timeSec);

      const isDeficit =
        game.lastTickStats.netMW < 0 && game.lastTickStats.batteryDeltaMW >= -0.2;
      drawPowerLines(ctx, game.grid, originX, originY, zoom, timeSec, isDeficit);

      // 4. Hovering unowned parcel -> show 4x4 purchase overlay; otherwise show synergy links & preview badge
      const hoverTile = hover ? game.grid[hover.y]?.[hover.x] : null;
      if (hover && hoverTile && !hoverTile.owned) {
        const px = Math.floor(hover.x / PARCEL_SIZE);
        const py = Math.floor(hover.y / PARCEL_SIZE);
        const pCheck = canBuyParcel(game, px, py);
        const label = pCheck.ok
          ? `Comprar parcela 4×4 ($${pCheck.cost})`
          : pCheck.reason ?? `Parcela ($${pCheck.cost})`;
        drawParcelHoverOverlay(ctx, px, py, game.grid, originX, originY, zoom, label, pCheck.ok);
      } else if (hover && selectedTool && selectedTool !== 'demolish' && previewSynergy) {
        drawSynergyLinks(
          ctx,
          hover,
          previewSynergy.linkedCoords,
          game.grid,
          originX,
          originY,
          zoom,
          timeSec
        );
        const hTile = game.grid[hover.y][hover.x];
        const hPos = gridToScreen(hover.x, hover.y, originX, originY, zoom);
        const hTopY = hPos.sy - getTerrainElevation(hTile.terrain) * zoom;

        if (!previewCheck?.ok && previewCheck?.reason) {
          drawSynergyBadge(ctx, hPos.sx, hTopY, zoom, previewCheck.reason, false);
        } else if (previewCheck?.isReplace) {
          const sign = previewCheck.netCost >= 0 ? `-$${previewCheck.netCost}` : `+$${Math.abs(previewCheck.netCost)}`;
          drawSynergyBadge(
            ctx,
            hPos.sx,
            hTopY,
            zoom,
            `Reemplazar → Nv.${previewCheck.targetLevel} (${sign} neto)`,
            true
          );
        } else if (previewSynergy.bonuses.length > 0) {
          const bonusPct = Math.round((previewSynergy.totalMultiplier - 1) * 100);
          const first = previewSynergy.bonuses[0];
          const text =
            bonusPct > 0
              ? `+${bonusPct}% (${previewSynergy.bonuses.map((b) => b.label).join(' · ')})`
              : first.label;
          drawSynergyBadge(ctx, hPos.sx, hTopY, zoom, text, true);
        }
      }

      // 5. Weather overlay
      drawWeatherOverlay(ctx, w, h, game.weather, timeSec);

      // 5b. Subtle crisis vignette (amber during warning, crimson during active impact)
      if (game.activeCrisis) {
        const isWarn = game.activeCrisis.phase === 'warning';
        const pulse = (isWarn ? 0.08 : 0.14) + 0.06 * Math.sin(timeSec * 3.5);
        const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, isWarn ? `rgba(245, 158, 11, ${pulse})` : `rgba(225, 29, 72, ${pulse})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }

      // 6. Floating action texts
      drawFloatingTexts(ctx, floatingTexts, game.grid, originX, originY, zoom);

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Mouse handlers with accurate diamond hit-testing (checking elevated highland first)
  const pickTileAt = (clientX: number, clientY: number): GridCoord | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { originX, originY } = computeOrigin();
    const zoom = cameraRef.current.zoom;
    const grid = useGameStore.getState().game.grid;

    // Test highland elevation first so raised tiles feel accurate
    const high = screenToGrid(sx, sy, originX, originY, zoom, 14);
    if (high && grid[high.y]?.[high.x]?.terrain === 'highland') return high;

    const flat = screenToGrid(sx, sy, originX, originY, zoom, 0);
    if (flat && grid[flat.y]?.[flat.x]?.terrain !== 'river') return flat;

    const low = screenToGrid(sx, sy, originX, originY, zoom, -4);
    if (low && grid[low.y]?.[low.x]?.terrain === 'river') return low;

    return flat;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pointers = activePointersRef.current;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const cam = cameraRef.current;
    if (pointers.size === 1) {
      cam.isDragging = true;
      cam.dragMoved = false;
      cam.wasPinching = false;
      cam.startX = e.clientX;
      cam.startY = e.clientY;
      cam.lastMouseX = e.clientX;
      cam.lastMouseY = e.clientY;
    } else if (pointers.size === 2) {
      // Begin 2-finger pinch-to-zoom
      const pts = Array.from(pointers.values());
      cam.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      cam.pinchStartZoom = cam.zoom;
      cam.wasPinching = true;
      cam.dragMoved = true;
      hoverRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pointers = activePointersRef.current;
    const cam = cameraRef.current;

    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (cam.pinchStartDist > 10) {
        const nextZoom = cam.pinchStartZoom * (dist / cam.pinchStartDist);
        cam.zoom = Math.max(0.38, Math.min(1.5, nextZoom));
      }
      return;
    }

    if (cam.isDragging && pointers.size === 1) {
      const dx = e.clientX - cam.lastMouseX;
      const dy = e.clientY - cam.lastMouseY;
      const totalMove = Math.hypot(e.clientX - cam.startX, e.clientY - cam.startY);
      const dragThreshold = e.pointerType === 'touch' ? 9 : 4;
      if (totalMove > dragThreshold) cam.dragMoved = true;
      if (cam.dragMoved) {
        cam.panX += dx;
        cam.panY += dy;
      }
      cam.lastMouseX = e.clientX;
      cam.lastMouseY = e.clientY;
    }

    // Only show hover preview for mouse/pen pointers (touch taps immediately)
    if (e.pointerType !== 'touch') {
      hoverRef.current = pickTileAt(e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pointers = activePointersRef.current;
    pointers.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const cam = cameraRef.current;
    if (pointers.size > 0) {
      // Transitioning from 2 fingers back to 1 finger
      const remaining = Array.from(pointers.values())[0];
      cam.lastMouseX = remaining.x;
      cam.lastMouseY = remaining.y;
      return;
    }

    const wasDragOrPinch = cam.dragMoved || cam.wasPinching;
    cam.isDragging = false;
    cam.dragMoved = false;
    cam.wasPinching = false;
    if (wasDragOrPinch) return;

    const coord = pickTileAt(e.clientX, e.clientY);
    if (!coord) {
      useGameStore.getState().selectTile(null);
      return;
    }

    const store = useGameStore.getState();
    const { selectedTool, game } = store;
    const clickedTile = game.grid[coord.y]?.[coord.x];

    // Clicking/tapping an unowned outer parcel buys it directly!
    if (clickedTile && !clickedTile.owned) {
      const px = Math.floor(coord.x / PARCEL_SIZE);
      const py = Math.floor(coord.y / PARCEL_SIZE);
      store.buyParcel(px, py);
      return;
    }

    if (selectedTool === 'demolish') {
      store.demolishTile(coord.x, coord.y);
    } else if (selectedTool) {
      // Build on empty tile OR destroy & replace an existing building on top!
      store.buildOnTile(coord.x, coord.y);
    } else {
      const tile = game.grid[coord.y]?.[coord.x];
      store.selectTile(tile ? coord : null);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      cameraRef.current.isDragging = false;
      cameraRef.current.dragMoved = false;
      cameraRef.current.wasPinching = false;
    }
    hoverRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    adjustZoom(delta);
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (activePointersRef.current.size === 0) hoverRef.current = null;
        }}
        onWheel={handleWheel}
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Compact camera controls (clear above BuildDock on mobile & desktop) */}
      <div className="pointer-events-auto absolute bottom-[102px] right-2.5 z-10 flex flex-col gap-1.5 sm:bottom-[132px] sm:right-4">
        <button
          type="button"
          onClick={() => adjustZoom(0.14)}
          title="Acercar"
          className="glass-panel flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-300"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(-0.14)}
          title="Alejar"
          className="glass-panel flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-300"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={resetCamera}
          title="Centrar cámara"
          className="glass-panel flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-300"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
