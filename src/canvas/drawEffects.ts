import {
  ActiveCrisis,
  FloatingText,
  GRID_CENTER,
  GRID_SIZE,
  GridCoord,
  PARCEL_SIZE,
  Tile,
  WeatherType,
} from '../types/game';
import { HALF_H, HALF_W, drawDiamondPath, getTerrainElevation, gridToScreen } from './isoMath';

/**
 * Returns 0 for bright day (10:00-15:30), 1 for deep night (22:00-04:00), smooth transitions at dawn/dusk.
 */
export function getNightFactor(hourOfDay: number): number {
  if (hourOfDay >= 9.5 && hourOfDay <= 15.5) return 0;
  if (hourOfDay >= 21.5 || hourOfDay <= 4.5) return 1;
  if (hourOfDay < 9.5) return 1 - (hourOfDay - 4.5) / 5;
  return (hourOfDay - 15.5) / 6;
}

let skyCacheCanvas: HTMLCanvasElement | null = null;
let skyCacheKey = '';

export function drawSkyBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  hourOfDay: number,
  weather: WeatherType
): void {
  const night = getNightFactor(hourOfDay);
  const hourBucket = Math.round(hourOfDay * 4);
  const key = `${w}x${h}:${hourBucket}:${weather}`;

  if (typeof document !== 'undefined') {
    if (!skyCacheCanvas) {
      skyCacheCanvas = document.createElement('canvas');
    }
    if (skyCacheKey !== key) {
      skyCacheCanvas.width = Math.max(1, Math.floor(w));
      skyCacheCanvas.height = Math.max(1, Math.floor(h));
      const sctx = skyCacheCanvas.getContext('2d', { alpha: false });
      if (sctx) {
        renderSkyBackdropDirect(sctx, w, h, hourOfDay, night, weather);
        skyCacheKey = key;
      }
    }
    if (skyCacheKey === key) {
      ctx.drawImage(skyCacheCanvas, 0, 0, w, h);
      return;
    }
  }

  renderSkyBackdropDirect(ctx, w, h, hourOfDay, night, weather);
}

function renderSkyBackdropDirect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  hourOfDay: number,
  night: number,
  weather: WeatherType
): void {
  const isDawn = hourOfDay >= 5 && hourOfDay < 9;
  const isDusk = hourOfDay >= 16 && hourOfDay < 21;

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.35, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  if (isDawn) {
    grad.addColorStop(0, '#3a425e');
    grad.addColorStop(0.5, '#1d2740');
    grad.addColorStop(1, '#0b1020');
  } else if (isDusk) {
    grad.addColorStop(0, '#4d2c4a');
    grad.addColorStop(0.55, '#1a1b34');
    grad.addColorStop(1, '#070b18');
  } else if (night > 0.6) {
    grad.addColorStop(0, '#0f1c36');
    grad.addColorStop(0.65, '#070e1d');
    grad.addColorStop(1, '#03060d');
  } else if (weather === 'storm') {
    grad.addColorStop(0, '#1e2c44');
    grad.addColorStop(1, '#080c14');
  } else if (weather === 'heatwave') {
    grad.addColorStop(0, '#3b2b1e');
    grad.addColorStop(0.6, '#182032');
    grad.addColorStop(1, '#090e18');
  } else {
    grad.addColorStop(0, '#1e4260');
    grad.addColorStop(0.55, '#0f2035');
    grad.addColorStop(1, '#060d18');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient starfield at night
  if (night > 0.25) {
    ctx.fillStyle = `rgba(226, 232, 240, ${night * 0.35})`;
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197 + 53) % 1000) / 1000 * w;
      const sy = ((i * 311 + 29) % 1000) / 1000 * h * 0.65;
      const r = (i % 3 === 0 ? 1.5 : 0.9);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawPowerLines(
  ctx: CanvasRenderingContext2D,
  grid: Tile[][],
  originX: number,
  originY: number,
  zoom: number,
  timeSec: number,
  isDeficit: boolean
): void {
  const cityAnchorX = GRID_CENTER;
  const cityAnchorY = GRID_CENTER;
  const cityPos = gridToScreen(cityAnchorX, cityAnchorY, originX, originY, zoom);
  const cityCy = cityPos.sy + HALF_H * zoom;

  const lineColor = isDeficit ? 'rgba(251, 146, 60, 0.38)' : 'rgba(34, 211, 238, 0.28)';
  const pulseColor = isDeficit ? '#fb923c' : '#67e8f9';

  ctx.save();
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = grid[y][x];
      if (!tile.building) continue;
      if (tile.building.type === 'research_lab') continue;

      const pos = gridToScreen(x, y, originX, originY, zoom);
      const elev = getTerrainElevation(tile.terrain) * zoom;
      const startX = pos.sx;
      const startY = pos.sy - elev + HALF_H * zoom;

      const midX = (startX + cityPos.sx) / 2;
      const midY = (startY + cityCy) / 2 - 10 * zoom;

      // Conduit arc
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = Math.max(1, 1.5 * zoom);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(midX, midY, cityPos.sx, cityCy);
      ctx.stroke();

      // Animated energy pulse traveling toward the City Core
      const t = (timeSec * 0.65 + (x * 0.17 + y * 0.23)) % 1;
      const omt = 1 - t;
      const px = omt * omt * startX + 2 * omt * t * midX + t * t * cityPos.sx;
      const py = omt * omt * startY + 2 * omt * t * midY + t * t * cityCy;

      ctx.fillStyle = pulseColor;
      ctx.beginPath();
      ctx.arc(px, py, 2.8 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawSynergyLinks(
  ctx: CanvasRenderingContext2D,
  fromCoord: GridCoord,
  linkedCoords: GridCoord[],
  grid: Tile[][],
  originX: number,
  originY: number,
  zoom: number,
  timeSec: number
): void {
  if (linkedCoords.length === 0) return;

  const fromTile = grid[fromCoord.y]?.[fromCoord.x];
  if (!fromTile) return;
  const fromPos = gridToScreen(fromCoord.x, fromCoord.y, originX, originY, zoom);
  const fromElev = getTerrainElevation(fromTile.terrain) * zoom;
  const fx = fromPos.sx;
  const fy = fromPos.sy - fromElev + HALF_H * zoom;

  const pulse = 0.6 + 0.4 * Math.sin(timeSec * 6);
  ctx.save();
  for (const lc of linkedCoords) {
    const lt = grid[lc.y]?.[lc.x];
    if (!lt) continue;
    const lp = gridToScreen(lc.x, lc.y, originX, originY, zoom);
    const lElev = getTerrainElevation(lt.terrain) * zoom;
    const tx = lp.sx;
    const ty = lp.sy - lElev + HALF_H * zoom;

    ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
    ctx.lineWidth = Math.max(1.8, 2.6 * zoom);
    ctx.setLineDash([5 * zoom, 4 * zoom]);
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // Small glowing node on linked neighbor
    ctx.setLineDash([]);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(tx, ty, 4 * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  weather: WeatherType,
  timeSec: number
): void {
  if (weather === 'storm') {
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 72; i++) {
      const rx = ((i * 89 + timeSec * 460) % (w + 160)) - 80;
      const ry = ((i * 137 + timeSec * 680) % (h + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 28);
      ctx.stroke();
    }
    // Subtle occasional atmospheric lightning pulse
    const flash = Math.sin(timeSec * 0.9) > 0.992 ? 0.14 : 0;
    if (flash > 0) {
      ctx.fillStyle = `rgba(224, 242, 254, ${flash})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  } else if (weather === 'windy') {
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) {
      const wx = ((i * 190 + timeSec * 210) % (w + 260)) - 130;
      const wy = ((i * 97 + 40) % h);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 55, wy - 8, wx + 110, wy);
      ctx.stroke();
    }
    ctx.restore();
  } else if (weather === 'cloudy') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.fillRect(0, 0, w, h);
    // Drifting soft cloud shadows crossing the island
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 340 + timeSec * (24 + i * 5)) % (w + 420)) - 210;
      const cy = h * (0.24 + (i % 3) * 0.22);
      const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 170);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 190, 95, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (weather === 'heatwave') {
    ctx.save();
    const pulse = 0.08 + 0.03 * Math.sin(timeSec * 1.4);
    const sunGrad = ctx.createRadialGradient(w * 0.18, h * 0.12, 10, w * 0.18, h * 0.12, Math.max(w, h) * 0.65);
    sunGrad.addColorStop(0, `rgba(251, 146, 60, ${pulse * 1.9})`);
    sunGrad.addColorStop(0.5, `rgba(245, 158, 11, ${pulse * 0.6})`);
    sunGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  floatingTexts: FloatingText[],
  grid: Tile[][],
  originX: number,
  originY: number,
  zoom: number
): void {
  const now = Date.now();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(13 * Math.max(0.85, zoom))}px "JetBrains Mono", monospace`;

  for (const ft of floatingTexts) {
    const age = (now - ft.createdAt) / 1400;
    if (age < 0 || age > 1) continue;
    const tile = grid[ft.gridY]?.[ft.gridX];
    const elev = tile ? getTerrainElevation(tile.terrain) * zoom : 0;
    const pos = gridToScreen(ft.gridX, ft.gridY, originX, originY, zoom);
    const x = pos.sx;
    const y = pos.sy - elev - 18 * zoom - age * 36 * zoom;

    ctx.globalAlpha = 1 - age * age;
    ctx.fillStyle = 'rgba(6, 11, 20, 0.85)';
    ctx.fillText(ft.text, x + 1, y + 1.5);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, x, y);
  }
  ctx.restore();
}

export function drawSynergyBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  zoom: number,
  label: string,
  valid: boolean
): void {
  ctx.save();
  ctx.font = `600 11px "Inter", sans-serif`;
  const textW = ctx.measureText(label).width;
  const padX = 8;
  const bw = textW + padX * 2;
  const bh = 22;
  const bx = cx - bw / 2;
  const by = topY - 34 * zoom;

  ctx.fillStyle = valid ? 'rgba(6, 78, 59, 0.92)' : 'rgba(136, 19, 55, 0.92)';
  ctx.strokeStyle = valid ? 'rgba(52, 211, 153, 0.8)' : 'rgba(251, 113, 133, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, by + bh / 2);
  ctx.restore();
}

export function drawTileHighlight(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  zoom: number,
  color: string,
  lineWidth = 2
): void {
  const hw = HALF_W * zoom;
  const hh = HALF_H * zoom;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx + hw, topY + hh);
  ctx.lineTo(cx, topY + hh * 2);
  ctx.lineTo(cx - hw, topY + hh);
  ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

export function drawCrisisAreaOverlay(
  ctx: CanvasRenderingContext2D,
  crisis: ActiveCrisis | null,
  grid: Tile[][],
  originX: number,
  originY: number,
  zoom: number,
  timeSec: number
): void {
  if (!crisis?.area) return;
  const { x: cx, y: cy, r } = crisis.area;
  const pulse = 0.22 + 0.12 * Math.sin(timeSec * 4.5);
  const hw = HALF_W * zoom;
  const hh = HALF_H * zoom;

  ctx.save();
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (Math.hypot(x - cx, y - cy) > r) continue;
      const tile = grid[y][x];
      const pos = gridToScreen(x, y, originX, originY, zoom);
      const topY = pos.sy - getTerrainElevation(tile.terrain) * zoom;
      drawDiamondPath(ctx, pos.sx, topY, hw, hh);
      ctx.fillStyle =
        crisis.phase === 'warning'
          ? `rgba(245, 158, 11, ${pulse * 0.75})`
          : `rgba(244, 63, 94, ${pulse})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawParcelHoverOverlay(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  grid: Tile[][],
  originX: number,
  originY: number,
  zoom: number,
  label: string,
  affordable: boolean
): void {
  const minX = px * PARCEL_SIZE;
  const minY = py * PARCEL_SIZE;
  const hw = HALF_W * zoom;
  const hh = HALF_H * zoom;

  ctx.save();
  for (let y = minY; y < minY + PARCEL_SIZE; y++) {
    for (let x = minX; x < minX + PARCEL_SIZE; x++) {
      const tile = grid[y]?.[x];
      if (!tile) continue;
      const pos = gridToScreen(x, y, originX, originY, zoom);
      const topY = pos.sy - getTerrainElevation(tile.terrain) * zoom;
      drawDiamondPath(ctx, pos.sx, topY, hw, hh);
      ctx.fillStyle = affordable ? 'rgba(34, 211, 238, 0.16)' : 'rgba(244, 63, 94, 0.12)';
      ctx.fill();
      ctx.strokeStyle = affordable ? 'rgba(34, 211, 238, 0.55)' : 'rgba(244, 63, 94, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  ctx.restore();

  const centerPos = gridToScreen(minX + 1.5, minY + 1.5, originX, originY, zoom);
  drawSynergyBadge(ctx, centerPos.sx, centerPos.sy, zoom, label, affordable);
}
