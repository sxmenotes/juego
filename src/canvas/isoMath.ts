import { GRID_SIZE, GridCoord } from '../types/game';

export const TILE_W = 92;
export const TILE_H = 46;
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;

export function gridToScreen(
  gx: number,
  gy: number,
  originX: number,
  originY: number,
  zoom: number
): { sx: number; sy: number } {
  const sx = originX + (gx - gy) * HALF_W * zoom;
  const sy = originY + (gx + gy) * HALF_H * zoom;
  return { sx, sy };
}

export function screenToGrid(
  sx: number,
  sy: number,
  originX: number,
  originY: number,
  zoom: number,
  elevationPx = 0
): GridCoord | null {
  const dx = (sx - originX) / zoom;
  const dy = (sy - originY + elevationPx * zoom) / zoom;
  const gx = (dx / HALF_W + dy / HALF_H) / 2;
  const gy = (dy / HALF_H - dx / HALF_W) / 2;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  if (ix < 0 || ix >= GRID_SIZE || iy < 0 || iy >= GRID_SIZE) return null;
  return { x: ix, y: iy };
}

export function getTerrainElevation(terrain: string): number {
  if (terrain === 'highland') return 14;
  if (terrain === 'river') return -4;
  if (terrain === 'city') return 4;
  return 0;
}

export function drawDiamondPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + hw, cy + hh);
  ctx.lineTo(cx, cy + hh * 2);
  ctx.lineTo(cx - hw, cy + hh);
  ctx.closePath();
}

export function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  depth: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  strokeColor?: string
): void {
  // Top face
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + hw, cy + hh);
  ctx.lineTo(cx, cy + hh * 2);
  ctx.lineTo(cx - hw, cy + hh);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + hh);
  ctx.lineTo(cx, cy + hh * 2);
  ctx.lineTo(cx, cy + hh * 2 + depth);
  ctx.lineTo(cx - hw, cy + hh + depth);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();

  // Right face
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy + hh);
  ctx.lineTo(cx, cy + hh * 2);
  ctx.lineTo(cx, cy + hh * 2 + depth);
  ctx.lineTo(cx + hw, cy + hh + depth);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
}
