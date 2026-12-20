import { BuildingInstance, Tile } from '../types/game';
import {
  HALF_H,
  HALF_W,
  drawDiamondPath,
  drawIsoBox,
  getTerrainElevation,
} from './isoMath';

export interface DrawBuildingContext {
  timeSec: number;
  nightFactor: number; // 0 = bright day, 1 = deep night
  windSpeedFactor: number;
  batterySoC: number; // 0..1
  stability: number; // 0..100
  solarFactor: number; // 0..1
  isGhost?: boolean;
  ghostValid?: boolean;
}

export function drawTerrainTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  sx: number,
  sy: number,
  zoom: number,
  timeSec: number,
  nightFactor: number,
  stability: number,
  cityLevel = 1,
  rationingEnabled = false
): { topX: number; topY: number } {
  const hw = HALF_W * zoom;
  const hh = HALF_H * zoom;
  const elev = getTerrainElevation(tile.terrain) * zoom;
  const topY = sy - elev;
  const baseDepth = (tile.terrain === 'highland' ? 28 : tile.terrain === 'river' ? 10 : 14) * zoom;

  const alt = (tile.x + tile.y) % 2 === 0;
  const dayBright = 1 - Math.min(1, Math.max(0, nightFactor)); // 1 = midday, 0 = night

  if (tile.terrain === 'plains') {
    const top =
      dayBright > 0.6
        ? alt ? '#23594a' : '#286453'
        : dayBright > 0.25
        ? alt ? '#1d453b' : '#214d42'
        : alt ? '#142d2b' : '#173330';
    const left = dayBright > 0.5 ? '#12302a' : '#0b1c1c';
    const right = dayBright > 0.5 ? '#193d36' : '#0f2524';
    drawIsoBox(ctx, sx, topY, hw, hh, baseDepth, top, left, right, 'rgba(167, 243, 208, 0.11)');
    // subtle corner grass highlight
    ctx.fillStyle = `rgba(110, 231, 183, ${0.06 + dayBright * 0.08})`;
    drawDiamondPath(ctx, sx, topY + 2 * zoom, hw * 0.78, hh * 0.78);
    ctx.fill();

    // Living world: deterministic decorative mini-trees & rocks on empty plains
    if (!tile.building) {
      const seed = (tile.x * 37 + tile.y * 17) % 11;
      if (seed === 1 || seed === 5) {
        drawMiniTree(ctx, sx - 12 * zoom, topY + hh - 3 * zoom, zoom, dayBright);
        if (seed === 1) {
          drawMiniTree(ctx, sx + 10 * zoom, topY + hh + 3 * zoom, zoom * 0.85, dayBright);
        }
      } else if (seed === 8) {
        ctx.fillStyle = dayBright > 0.5 ? 'rgba(148, 163, 184, 0.48)' : 'rgba(71, 85, 105, 0.45)';
        ctx.beginPath();
        ctx.ellipse(sx + 6 * zoom, topY + hh + 1 * zoom, 5 * zoom, 2.8 * zoom, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (tile.terrain === 'highland') {
    const top =
      dayBright > 0.6
        ? alt ? '#3f6a66' : '#467470'
        : dayBright > 0.25
        ? alt ? '#31524f' : '#375b58'
        : alt ? '#233b3c' : '#274244';
    const left = dayBright > 0.5 ? '#203c3e' : '#142629';
    const right = dayBright > 0.5 ? '#2a4c4f' : '#1b3135';
    drawIsoBox(ctx, sx, topY, hw, hh, baseDepth, top, left, right, 'rgba(186, 230, 253, 0.2)');
    // Top plateau rim
    drawDiamondPath(ctx, sx, topY + 3 * zoom, hw * 0.74, hh * 0.74);
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.14 + dayBright * 0.14})`;
    ctx.lineWidth = Math.max(0.8, 1 * zoom);
    ctx.stroke();
    // Tiny wind chevron indicator when empty
    if (!tile.building) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
      ctx.lineWidth = Math.max(1, 1.4 * zoom);
      ctx.beginPath();
      ctx.moveTo(sx - 6 * zoom, topY + hh + 2 * zoom);
      ctx.lineTo(sx, topY + hh - 3 * zoom);
      ctx.lineTo(sx + 6 * zoom, topY + hh + 2 * zoom);
      ctx.stroke();
    }
  } else if (tile.terrain === 'river') {
    const top = dayBright > 0.5 ? '#0369a1' : '#0a3a58';
    const left = dayBright > 0.5 ? '#075985' : '#06263b';
    const right = dayBright > 0.5 ? '#0c4a6e' : '#05304a';
    drawIsoBox(ctx, sx, topY, hw, hh, baseDepth, top, left, right, 'rgba(125, 211, 252, 0.24)');
    // Animated water shimmer lines
    ctx.save();
    drawDiamondPath(ctx, sx, topY, hw, hh);
    ctx.clip();
    const waveOffset = ((timeSec * 18 + tile.x * 9 + tile.y * 13) % 24) - 12;
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.26 + dayBright * 0.18})`;
    ctx.lineWidth = Math.max(1, 1.5 * zoom);
    for (let i = -1; i <= 1; i++) {
      const oy = topY + hh + (i * 8 + waveOffset * 0.35) * zoom;
      ctx.beginPath();
      ctx.moveTo(sx - 18 * zoom + i * 5 * zoom, oy - 3 * zoom);
      ctx.quadraticCurveTo(sx + i * 5 * zoom, oy + 2 * zoom, sx + 18 * zoom + i * 5 * zoom, oy - 3 * zoom);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle autonomous glowing river barge on select river tiles
    if (!tile.building && tile.owned && ((tile.x === 11 && tile.y === 5) || (tile.x === 11 && tile.y === 10))) {
      const drift = Math.sin(timeSec * 0.7 + tile.y) * 10 * zoom;
      const bx = sx + drift;
      const by = topY + hh + drift * 0.25;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(bx, by, 5.5 * zoom, 2.8 * zoom, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = nightFactor > 0.3 ? '#67e8f9' : '#e0f2fe';
      ctx.beginPath();
      ctx.arc(bx + 2 * zoom, by - 1 * zoom, 1.4 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (tile.terrain === 'city') {
    drawIsoBox(ctx, sx, topY, hw, hh, baseDepth + 4 * zoom, '#1e293b', '#0f172a', '#172033', 'rgba(56, 189, 248, 0.25)');
    drawCityTowers(ctx, tile.x, tile.y, sx, topY + hh, zoom, nightFactor, stability, timeSec, cityLevel, rationingEnabled);
  } else if (tile.terrain === 'industrial') {
    drawIsoBox(ctx, sx, topY, hw, hh, baseDepth, '#2a2b34', '#18181f', '#20212a', 'rgba(251, 146, 60, 0.18)');
    drawIndustrialBlocks(ctx, sx, topY + hh, zoom, nightFactor, timeSec);
  }

  // Dim unowned outer parcels so owned territory reads clearly at a glance
  if (!tile.owned) {
    drawDiamondPath(ctx, sx, topY, hw, hh);
    ctx.fillStyle = 'rgba(4, 9, 20, 0.56)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  return { topX: sx, topY };
}

function drawMiniTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  zoom: number,
  dayBright: number
): void {
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x + 3 * zoom, y + 1 * zoom, 5 * zoom, 2.3 * zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  // Trunk
  ctx.fillStyle = '#451a03';
  ctx.fillRect(x - 1 * zoom, y - 4 * zoom, 2 * zoom, 4.5 * zoom);
  // Layered solarpunk pine crown
  ctx.fillStyle = dayBright > 0.5 ? '#10b981' : '#065f46';
  ctx.beginPath();
  ctx.moveTo(x, y - 12 * zoom);
  ctx.lineTo(x + 5 * zoom, y - 3.5 * zoom);
  ctx.lineTo(x - 5 * zoom, y - 3.5 * zoom);
  ctx.closePath();
  ctx.fill();
}

function drawCityTowers(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  cx: number,
  cy: number,
  zoom: number,
  nightFactor: number,
  stability: number,
  timeSec: number,
  cityLevel = 1,
  rationingEnabled = false
): void {
  const heightBoost = Math.min(26, (cityLevel - 1) * 3.5);
  const flicker =
    stability < 40 && Math.sin(timeSec * 19 + tx * 5 + ty * 7) > 0.35 ? 0.2 : 1;
  const rationingDim = rationingEnabled ? 0.35 : 1;
  const glowIntensity = Math.min(1, 0.35 + nightFactor * 0.65) * flicker * rationingDim;
  const isCorner = (tx === 7 && ty === 7);
  const towers = isCorner
    ? [
        { ox: -14, oy: -4, w: 12, d: 6, h: 42 + heightBoost * 0.8, top: '#334155', l: '#1e293b', r: '#273549', accent: '#38bdf8' },
        { ox: 12, oy: 2, w: 11, d: 5.5, h: 62 + heightBoost, top: '#475569', l: '#1e293b', r: '#334155', accent: '#22d3ee' },
        { ox: -2, oy: 8, w: 10, d: 5, h: 30 + heightBoost * 0.6, top: '#334155', l: '#162032', r: '#243247', accent: '#a78bfa' },
      ]
    : [
        { ox: -12, oy: 2, w: 11, d: 5.5, h: 34 + ((tx + ty) % 2) * 14 + heightBoost * 0.55, top: '#334155', l: '#1e293b', r: '#273549', accent: '#38bdf8' },
        { ox: 12, oy: -3, w: 11, d: 5.5, h: 46 + (tx % 2) * 8 + heightBoost * 0.7, top: '#475569', l: '#1c2839', r: '#2e3f56', accent: '#10b981' },
      ];

  for (const t of towers) {
    const bx = cx + t.ox * zoom;
    const by = cy + t.oy * zoom - t.h * zoom;
    drawIsoBox(ctx, bx, by, t.w * zoom, t.d * zoom, t.h * zoom, t.top, t.l, t.r, 'rgba(148,163,184,0.18)');

    // Lit skyscraper windows
    const rows = Math.floor(t.h / 8);
    ctx.fillStyle =
      stability < 40
        ? `rgba(251, 146, 60, ${0.45 * glowIntensity})`
        : `rgba(186, 230, 253, ${0.65 * glowIntensity})`;
    for (let r = 1; r < rows; r++) {
      const wy = by + t.d * zoom + (r * 7.5 + 1) * zoom;
      ctx.fillRect(bx - t.w * 0.65 * zoom, wy, 3 * zoom, 2.2 * zoom);
      ctx.fillRect(bx + t.w * 0.25 * zoom, wy, 3 * zoom, 2.2 * zoom);
    }

    // Beacon spire on tallest tower
    if (t.h >= 50) {
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.7)';
      ctx.lineWidth = Math.max(1, 1.4 * zoom);
      ctx.beginPath();
      ctx.moveTo(bx, by + t.d * zoom);
      ctx.lineTo(bx, by - 12 * zoom);
      ctx.stroke();

      const blink = 0.55 + 0.45 * Math.sin(timeSec * 3.5);
      ctx.fillStyle = `rgba(34, 211, 238, ${blink})`;
      ctx.beginPath();
      ctx.arc(bx, by - 12 * zoom, 2.4 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawIndustrialBlocks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  nightFactor: number,
  timeSec: number
): void {
  drawIsoBox(ctx, cx - 8 * zoom, cy - 18 * zoom, 15 * zoom, 7.5 * zoom, 18 * zoom, '#4b5563', '#1f2937', '#374151');
  // Small stack
  drawIsoBox(ctx, cx + 10 * zoom, cy - 28 * zoom, 5 * zoom, 2.5 * zoom, 26 * zoom, '#6b7280', '#2d333d', '#444b57');
  // Soft smoke puff
  const drift = (timeSec * 8) % 18;
  ctx.fillStyle = `rgba(148, 163, 184, ${0.22 - drift * 0.01})`;
  ctx.beginPath();
  ctx.arc(cx + (10 + drift * 0.45) * zoom, cy - (32 + drift * 0.8) * zoom, (3.5 + drift * 0.2) * zoom, 0, Math.PI * 2);
  ctx.fill();
  // Warm amber loading bay light
  ctx.fillStyle = `rgba(251, 146, 60, ${0.4 + nightFactor * 0.5})`;
  ctx.fillRect(cx - 12 * zoom, cy - 3 * zoom, 6 * zoom, 3 * zoom);
}

export function drawBuilding(
  ctx: CanvasRenderingContext2D,
  building: BuildingInstance,
  cx: number,
  topY: number,
  zoom: number,
  info: DrawBuildingContext
): void {
  const cy = topY + HALF_H * zoom;
  ctx.save();
  if (info.isGhost) {
    ctx.globalAlpha = info.ghostValid ? 0.72 : 0.45;
  }

  switch (building.type) {
    case 'solar':
      drawSolar(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'wind':
      drawWind(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'battery':
      drawBattery(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'gas':
      drawGas(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'hydro':
      drawHydro(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'substation':
      drawSubstation(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'research_lab':
      drawResearchLab(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'geothermal':
      drawGeothermal(ctx, cx, cy, zoom, building.level, info);
      break;
    case 'fusion':
      drawFusion(ctx, cx, cy, zoom, building.level, info);
      break;
  }

  // Invalid ghost red tint
  if (info.isGhost && !info.ghostValid) {
    drawDiamondPath(ctx, cx, topY, HALF_W * zoom, HALF_H * zoom);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Damage / wear indicator when condition < 85%
  const cond = building.condition ?? 100;
  if (!info.isGhost && cond < 85) {
    const bw = 26 * zoom;
    const bh = 3.5 * zoom;
    const bx = cx - bw / 2;
    const by = topY - 12 * zoom;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = cond < 50 ? '#f43f5e' : '#f59e0b';
    ctx.fillRect(bx, by, (bw * Math.max(0, cond)) / 100, bh);
  }

  // Level pips (Lv 2 & Lv 3)
  if (!info.isGhost && building.level > 1) {
    const pipY = topY + HALF_H * zoom * 1.65;
    for (let i = 0; i < building.level; i++) {
      const px = cx + (i - (building.level - 1) / 2) * 7 * zoom;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(px, pipY, 3.2 * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = building.level === 3 ? '#facc15' : '#34d399';
      ctx.beginPath();
      ctx.arc(px, pipY, 2.0 * zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawSolar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  // Subtle concrete pad
  drawDiamondPath(ctx, cx, cy - 16 * zoom, 32 * zoom, 16 * zoom);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fill();

  const rows = level === 1 ? [[-11, -3], [11, 5]] : level === 2 ? [[-14, -5], [0, 1], [14, 7]] : [[-16, -6], [-5, -1], [6, 4], [17, 9]];
  const glint = 0.25 + 0.55 * info.solarFactor;

  for (const [ox, oy] of rows) {
    const px = cx + ox * zoom;
    const py = cy + oy * zoom;
    // Stand post
    ctx.fillStyle = '#64748b';
    ctx.fillRect(px - 1.5 * zoom, py - 6 * zoom, 3 * zoom, 7 * zoom);
    // Angled photovoltaic panel
    ctx.beginPath();
    ctx.moveTo(px - 11 * zoom, py - 4 * zoom);
    ctx.lineTo(px + 2 * zoom, py - 12 * zoom);
    ctx.lineTo(px + 13 * zoom, py - 6 * zoom);
    ctx.lineTo(px, py + 2 * zoom);
    ctx.closePath();
    ctx.fillStyle = info.solarFactor > 0.15 ? '#0284c7' : '#1e3a8a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
    ctx.lineWidth = Math.max(0.8, 1 * zoom);
    ctx.stroke();

    // Specular solar glint
    ctx.fillStyle = `rgba(253, 224, 71, ${glint * 0.45})`;
    ctx.beginPath();
    ctx.moveTo(px - 5 * zoom, py - 5 * zoom);
    ctx.lineTo(px + 1 * zoom, py - 9 * zoom);
    ctx.lineTo(px + 4 * zoom, py - 7 * zoom);
    ctx.lineTo(px - 2 * zoom, py - 3 * zoom);
    ctx.closePath();
    ctx.fill();
  }
}

function drawWind(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  const height = (46 + level * 7) * zoom;
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx + 8 * zoom, cy + 4 * zoom, 12 * zoom, 6 * zoom, 0, 0, Math.PI * 2);
  ctx.fill();

  // Base pad
  drawIsoBox(ctx, cx, cy - 5 * zoom, 10 * zoom, 5 * zoom, 5 * zoom, '#94a3b8', '#475569', '#64748b');

  // Tapered white mast
  ctx.beginPath();
  ctx.moveTo(cx - 3.6 * zoom, cy);
  ctx.lineTo(cx - 1.5 * zoom, cy - height);
  ctx.lineTo(cx + 1.5 * zoom, cy - height);
  ctx.lineTo(cx + 3.6 * zoom, cy);
  ctx.closePath();
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();

  // Nacelle hub
  const hubX = cx;
  const hubY = cy - height;
  const spinRate = 1.6 + info.windSpeedFactor * 2.4;
  const angle = info.timeSec * spinRate;
  const bladeLen = (21 + level * 3) * zoom;

  ctx.save();
  ctx.translate(hubX, hubY);
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * Math.PI * 2) / 3;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -1.6 * zoom);
    ctx.lineTo(bladeLen, -0.5 * zoom);
    ctx.lineTo(bladeLen, 0.6 * zoom);
    ctx.lineTo(0, 1.8 * zoom);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = Math.max(0.6, 0.8 * zoom);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Glowing rotor tip
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(hubX, hubY, 3.2 * zoom, 0, Math.PI * 2);
  ctx.fill();
}

function drawBattery(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  const unitCount = level === 1 ? 2 : level === 2 ? 3 : 4;
  const spacing = 11 * zoom;
  const startX = -((unitCount - 1) * spacing) / 2;
  const boxH = 18 * zoom;

  for (let i = 0; i < unitCount; i++) {
    const bx = cx + startX + i * spacing;
    const by = cy - boxH + (i % 2) * 3 * zoom;
    drawIsoBox(ctx, bx, by, 7 * zoom, 3.5 * zoom, boxH, '#334155', '#0f172a', '#1e293b', 'rgba(16, 185, 129, 0.35)');

    // Live vertical charge gauge directly on the front-right face
    const fillH = Math.max(2 * zoom, (boxH - 5 * zoom) * info.batterySoC);
    const barColor = info.batterySoC > 0.5 ? '#10b981' : info.batterySoC > 0.2 ? '#f59e0b' : '#f43f5e';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(bx + 1.5 * zoom, by + 6 * zoom, 3 * zoom, boxH - 5 * zoom);
    ctx.fillStyle = barColor;
    ctx.fillRect(bx + 1.5 * zoom, by + 6 * zoom + (boxH - 5 * zoom - fillH), 3 * zoom, fillH);
  }
}

function drawGas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  // Industrial concrete turbine hall
  drawIsoBox(ctx, cx, cy - 12 * zoom, 20 * zoom, 10 * zoom, 12 * zoom, '#52525b', '#27272a', '#3f3f46', 'rgba(249, 115, 22, 0.45)');
  // Twin steel exhaust stacks with combustion rim
  const stacks = level === 1 ? [-8, 6] : level === 2 ? [-10, 0, 10] : [-12, -4, 4, 12];
  for (const ox of stacks) {
    const sx = cx + ox * zoom;
    const sh = (20 + level * 3) * zoom;
    ctx.fillStyle = '#52525b';
    ctx.fillRect(sx - 3 * zoom, cy - sh, 6 * zoom, sh - 8 * zoom);
    // Warm orange combustion ring
    ctx.fillStyle = '#f97316';
    ctx.fillRect(sx - 3 * zoom, cy - sh, 6 * zoom, 2.2 * zoom);
    // Dark rising exhaust smoke puff
    const drift = (info.timeSec * 14 + ox * 3) % 22;
    ctx.fillStyle = `rgba(113, 113, 122, ${0.42 - drift * 0.017})`;
    ctx.beginPath();
    ctx.arc(sx + drift * 0.35 * zoom, cy - sh - (4 + drift * 0.85) * zoom, (3 + drift * 0.22) * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  // Glowing orange furnace strip
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(cx - 10 * zoom, cy - 4 * zoom, 8 * zoom, 3 * zoom);
}

function drawHydro(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  const h = (16 + level * 4) * zoom;
  drawIsoBox(ctx, cx, cy - h + 4 * zoom, 24 * zoom, 12 * zoom, h, '#94a3b8', '#475569', '#64748b', 'rgba(34,211,238,0.4)');
  // Animated spillway foam
  const foamPulse = 0.45 + 0.35 * Math.sin(info.timeSec * 6);
  ctx.fillStyle = `rgba(186, 230, 253, ${foamPulse})`;
  ctx.fillRect(cx - 12 * zoom, cy - 2 * zoom, 5 * zoom, 11 * zoom);
  ctx.fillRect(cx - 2 * zoom, cy + 2 * zoom, 5 * zoom, 11 * zoom);
  // Hydro turbine glow cap
  ctx.fillStyle = '#06b6d4';
  ctx.beginPath();
  ctx.arc(cx, cy - h + 12 * zoom, 4.5 * zoom, 0, Math.PI * 2);
  ctx.fill();
}

function drawSubstation(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  // Glowing synergy aura ring
  const pulse = 0.35 + 0.25 * Math.sin(info.timeSec * 3);
  ctx.strokeStyle = `rgba(34, 211, 238, ${pulse})`;
  ctx.lineWidth = Math.max(1.2, 2 * zoom);
  drawDiamondPath(ctx, cx, cy - 18 * zoom, 36 * zoom, 18 * zoom);
  ctx.stroke();

  // Transformer base
  drawIsoBox(ctx, cx, cy - 14 * zoom, 16 * zoom, 8 * zoom, 12 * zoom, '#475569', '#1e293b', '#334155', 'rgba(34, 211, 238, 0.5)');

  // Induction coils
  const coilCount = level === 1 ? 2 : 3;
  for (let i = 0; i < coilCount; i++) {
    const ox = (i - (coilCount - 1) / 2) * 9 * zoom;
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = Math.max(1.4, 2.2 * zoom);
    ctx.beginPath();
    ctx.moveTo(cx + ox, cy - 8 * zoom);
    ctx.lineTo(cx + ox, cy - 26 * zoom);
    ctx.stroke();

    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.arc(cx + ox, cy - 27 * zoom, 3.2 * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawResearchLab(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  _level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  drawIsoBox(ctx, cx, cy - 10 * zoom, 22 * zoom, 11 * zoom, 10 * zoom, '#4c1d95', '#1e1b4b', '#312e81', 'rgba(167, 139, 250, 0.45)');
  // Geodesic glass dome
  const grad = ctx.createRadialGradient(cx - 5 * zoom, cy - 24 * zoom, 2 * zoom, cx, cy - 16 * zoom, 18 * zoom);
  grad.addColorStop(0, 'rgba(221, 214, 254, 0.92)');
  grad.addColorStop(0.5, 'rgba(139, 92, 246, 0.72)');
  grad.addColorStop(1, 'rgba(46, 16, 101, 0.85)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy - 12 * zoom, 15 * zoom, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  // Orbiting light pulse
  const a = info.timeSec * 2.2;
  const ox = cx + Math.cos(a) * 16 * zoom;
  const oy = cy - 15 * zoom + Math.sin(a) * 5 * zoom;
  ctx.fillStyle = '#c4b5fd';
  ctx.beginPath();
  ctx.arc(ox, oy, 2.5 * zoom, 0, Math.PI * 2);
  ctx.fill();
}

function drawGeothermal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  _level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  drawIsoBox(ctx, cx, cy - 10 * zoom, 22 * zoom, 11 * zoom, 10 * zoom, '#431407', '#29150c', '#3b1e10', 'rgba(251, 146, 60, 0.45)');
  // Twin cooling stacks
  const stacks = [-10, 8];
  for (const ox of stacks) {
    const sx = cx + ox * zoom;
    ctx.fillStyle = '#78716c';
    ctx.beginPath();
    ctx.moveTo(sx - 6 * zoom, cy - 6 * zoom);
    ctx.lineTo(sx - 4 * zoom, cy - 30 * zoom);
    ctx.lineTo(sx + 4 * zoom, cy - 30 * zoom);
    ctx.lineTo(sx + 6 * zoom, cy - 6 * zoom);
    ctx.closePath();
    ctx.fill();
    // Rising steam puff
    const drift = (info.timeSec * 12 + ox * 2) % 20;
    ctx.fillStyle = `rgba(255, 237, 213, ${0.38 - drift * 0.017})`;
    ctx.beginPath();
    ctx.arc(sx + drift * 0.25 * zoom, cy - (32 + drift * 0.9) * zoom, (3.5 + drift * 0.22) * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  // Core thermal glow
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.arc(cx, cy - 6 * zoom, 4 * zoom, 0, Math.PI * 2);
  ctx.fill();
}

function drawFusion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  _level: 1 | 2 | 3,
  info: DrawBuildingContext
): void {
  drawIsoBox(ctx, cx, cy - 12 * zoom, 26 * zoom, 13 * zoom, 12 * zoom, '#3b0764', '#1e0a33', '#2e104d', 'rgba(232, 121, 249, 0.6)');
  // Magnetic torus ring
  const pulse = 0.75 + 0.25 * Math.sin(info.timeSec * 5);
  ctx.strokeStyle = `rgba(232, 121, 249, ${pulse})`;
  ctx.lineWidth = Math.max(3, 5.5 * zoom);
  ctx.beginPath();
  ctx.ellipse(cx, cy - 22 * zoom, 16 * zoom, 9 * zoom, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner plasma core
  const grad = ctx.createRadialGradient(cx, cy - 22 * zoom, 1 * zoom, cx, cy - 22 * zoom, 10 * zoom);
  grad.addColorStop(0, '#fdf4ff');
  grad.addColorStop(0.5, '#e879f9');
  grad.addColorStop(1, 'rgba(134, 25, 143, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy - 22 * zoom, 10 * zoom, 0, Math.PI * 2);
  ctx.fill();
}
