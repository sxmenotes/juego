import React, { useEffect, useRef } from 'react';
import { Crosshair, Minus, Plus } from 'lucide-react';
import { BUILDING_ORDER, WEATHERS } from '../data/buildings';
import { canBuildOnTile, getSolarCurve } from '../engine/simulation';
import { getTileSynergies } from '../engine/synergies';
import { useGameStore } from '../store/useGameStore';
import { GRID_SIZE, GridCoord } from '../types/game';
import { drawBuilding, drawTerrainTile } from './drawBuildings';
import {
  drawFloatingTexts,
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
    lastMouseX: 0,
    lastMouseY: 0,
  });
  const hoverRef = useRef<GridCoord | null>(null);
  const sizeRef = useRef({ w: window.innerWidth, h: window.innerHeight });

  const computeOrigin = () => {
    const { w, h } = sizeRef.current;
    const cam = cameraRef.current;
    const originX = w / 2 + cam.panX;
    const originY = h / 2 - (GRID_SIZE * HALF_H * cam.zoom) + 28 + cam.panY;
    return { originX, originY };
  };

  const resetCamera = () => {
    cameraRef.current.panX = 0;
    cameraRef.current.panY = 0;
    const { w, h } = sizeRef.current;
    // Ensure the full 10x10 isometric diamond (width ~920px, height ~490px) fits comfortably
    const fitW = (w - 48) / 960;
    const fitH = (h - 240) / 520;
    cameraRef.current.zoom = Math.max(0.62, Math.min(1.08, Math.min(fitW, fitH)));
  };

  const adjustZoom = (delta: number) => {
    cameraRef.current.zoom = Math.max(0.6, Math.min(1.6, cameraRef.current.zoom + delta));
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
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateSize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const dpr = window.devicePixelRatio || 1;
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

    const render = (nowMs: number) => {
      const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      const store = useGameStore.getState();
      store.tick(dtSec);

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

          // Existing building
          if (tile.building) {
            drawBuilding(ctx, tile.building, topX, topY, zoom, {
              timeSec,
              nightFactor,
              windSpeedFactor: weatherMeta.windMult,
              batterySoC,
              stability: game.stability,
              solarFactor,
            });
          } else if (isHovered && selectedTool && selectedTool !== 'demolish') {
            // Ghost preview
            drawBuilding(
              ctx,
              { id: 'ghost', type: selectedTool, level: 1, builtAtHour: 0 },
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
          }
        }
      }

      // 3. Flowing neon power lines to City Core
      const isDeficit =
        game.lastTickStats.netMW < 0 && game.lastTickStats.batteryDeltaMW >= -0.2;
      drawPowerLines(ctx, game.grid, originX, originY, zoom, timeSec, isDeficit);

      // 4. Synergy links & preview badge
      if (hover && selectedTool && selectedTool !== 'demolish' && previewSynergy) {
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

      // 5b. Subtle crimson crisis vignette when an active Grid Crisis is underway
      if (game.activeCrisis) {
        const pulse = 0.14 + 0.08 * Math.sin(timeSec * 3.5);
        const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
        vig.addColorStop(0, 'rgba(225, 29, 72, 0)');
        vig.addColorStop(1, `rgba(225, 29, 72, ${pulse})`);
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

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    cameraRef.current.isDragging = true;
    cameraRef.current.dragMoved = false;
    cameraRef.current.lastMouseX = e.clientX;
    cameraRef.current.lastMouseY = e.clientY;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cam = cameraRef.current;
    if (cam.isDragging) {
      const dx = e.clientX - cam.lastMouseX;
      const dy = e.clientY - cam.lastMouseY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) cam.dragMoved = true;
      cam.panX += dx;
      cam.panY += dy;
      cam.lastMouseX = e.clientX;
      cam.lastMouseY = e.clientY;
    }
    hoverRef.current = pickTileAt(e.clientX, e.clientY);
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cam = cameraRef.current;
    const wasDrag = cam.dragMoved;
    cam.isDragging = false;
    cam.dragMoved = false;
    if (wasDrag) return;

    const coord = pickTileAt(e.clientX, e.clientY);
    if (!coord) {
      useGameStore.getState().selectTile(null);
      return;
    }

    const store = useGameStore.getState();
    const { selectedTool, game } = store;

    if (selectedTool === 'demolish') {
      store.demolishTile(coord.x, coord.y);
    } else if (selectedTool) {
      const tile = game.grid[coord.y]?.[coord.x];
      if (tile?.building) {
        // Clicking an existing building inspects it
        store.selectTile(coord);
      } else {
        store.buildOnTile(coord.x, coord.y);
      }
    } else {
      const tile = game.grid[coord.y]?.[coord.x];
      store.selectTile(tile ? coord : null);
    }
  };

  const handleMouseLeave = () => {
    cameraRef.current.isDragging = false;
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
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onWheel={handleWheel}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Compact camera controls (clear above BuildDock on all viewports) */}
      <div className="pointer-events-auto absolute bottom-[132px] right-4 z-10 flex flex-col gap-1.5">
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
