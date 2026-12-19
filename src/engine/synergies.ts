import {
  BuildingType,
  GRID_SIZE,
  GridCoord,
  SynergyBonus,
  SynergyResult,
  Tile,
} from '../types/game';

const ORTHO_DIRS: GridCoord[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export function getNeighbors(grid: Tile[][], x: number, y: number): Tile[] {
  const out: Tile[] = [];
  for (const d of ORTHO_DIRS) {
    const nx = x + d.x;
    const ny = y + d.y;
    if (nx >= 0 && nx < GRID_SIZE && ny >= 0 && ny < GRID_SIZE) {
      out.push(grid[ny][nx]);
    }
  }
  return out;
}

/**
 * Computes exact synergy bonuses and linked tile coordinates for a building placed at (x, y).
 * Used identically by simulation, hover preview, and TileInspector so numbers always match.
 */
export function getTileSynergies(
  grid: Tile[][],
  x: number,
  y: number,
  buildingType: BuildingType,
  unlockedTechIds: string[] = []
): SynergyResult {
  const tile = grid[y]?.[x];
  if (!tile) {
    return { totalMultiplier: 1, bonuses: [], linkedCoords: [] };
  }

  const bonuses: SynergyBonus[] = [];
  const linkedCoords: GridCoord[] = [];
  const neighbors = getNeighbors(grid, x, y);
  const techSet = new Set(unlockedTechIds);

  // Terrain synergies
  if (buildingType === 'wind' && tile.terrain === 'highland') {
    bonuses.push({
      source: 'terrain_highland',
      label: 'Colina Alta',
      multiplierBonus: 0.35,
      kind: 'output',
    });
  }

  // Orthogonal substation boost (applies to generators & batteries)
  if (
    buildingType === 'solar' ||
    buildingType === 'wind' ||
    buildingType === 'gas' ||
    buildingType === 'hydro' ||
    buildingType === 'geothermal' ||
    buildingType === 'fusion' ||
    buildingType === 'battery'
  ) {
    let subCount = 0;
    for (const n of neighbors) {
      if (n.building?.type === 'substation') {
        subCount++;
        linkedCoords.push({ x: n.x, y: n.y });
      }
    }
    if (subCount > 0) {
      bonuses.push({
        source: 'substation',
        label: subCount > 1 ? `Subestación ×${subCount}` : 'Subestación',
        multiplierBonus: Math.min(subCount * 0.2, 0.4), // cap at +40% from 2+ substations
        kind: buildingType === 'battery' ? 'storage' : 'output',
      });
    }
  }

  // Gas turbine industrial adjacency bonus (+15%)
  if (buildingType === 'gas') {
    const indNeighbor = neighbors.find((n) => n.terrain === 'industrial');
    if (indNeighbor) {
      linkedCoords.push({ x: indNeighbor.x, y: indNeighbor.y });
      bonuses.push({
        source: 'industrial_gas',
        label: 'Zona Industrial',
        multiplierBonus: 0.15,
        kind: 'output',
      });
    }
  }

  // Solar cluster bonus (+10% for adjacent solar, max +20%)
  if (buildingType === 'solar') {
    let solarAdj = 0;
    for (const n of neighbors) {
      if (n.building?.type === 'solar') {
        solarAdj++;
        linkedCoords.push({ x: n.x, y: n.y });
      }
    }
    if (solarAdj > 0) {
      bonuses.push({
        source: 'solar_cluster',
        label: solarAdj > 1 ? `Parque Solar ×${solarAdj}` : 'Parque Solar',
        multiplierBonus: Math.min(solarAdj * 0.1, 0.2),
        kind: 'output',
      });
    }
  }

  // Geothermal & Fusion river cooling bonus
  if (buildingType === 'geothermal' || buildingType === 'fusion') {
    const riverNeighbor = neighbors.find((n) => n.terrain === 'river');
    if (riverNeighbor) {
      linkedCoords.push({ x: riverNeighbor.x, y: riverNeighbor.y });
      bonuses.push({
        source: 'river_cooling',
        label: 'Refrigeración Río',
        multiplierBonus: buildingType === 'fusion' ? 0.25 : 0.2,
        kind: 'output',
      });
    }
  }

  // Research Lab adjacent to City bonus
  if (buildingType === 'research_lab') {
    const cityNeighbor = neighbors.find((n) => n.terrain === 'city');
    if (cityNeighbor) {
      linkedCoords.push({ x: cityNeighbor.x, y: cityNeighbor.y });
      bonuses.push({
        source: 'city_campus',
        label: 'Proximidad Urbana',
        multiplierBonus: 0.25,
        kind: 'research',
      });
    }
  }

  // Substation hover preview: highlight neighbor buildings it will boost!
  if (buildingType === 'substation') {
    for (const n of neighbors) {
      if (
        n.building &&
        n.building.type !== 'substation' &&
        n.building.type !== 'research_lab'
      ) {
        linkedCoords.push({ x: n.x, y: n.y });
      }
    }
    if (linkedCoords.length > 0) {
      bonuses.push({
        source: 'substation_preview',
        label: `Potencia ${linkedCoords.length} vecino${linkedCoords.length > 1 ? 's' : ''}`,
        multiplierBonus: 0.2,
        kind: 'output',
      });
      return { totalMultiplier: 1, bonuses, linkedCoords };
    }
  }

  // Tech bonuses
  if (buildingType === 'solar' && techSet.has('perovskite')) {
    bonuses.push({
      source: 'tech_perovskite',
      label: 'Perovskita (I+D)',
      multiplierBonus: 0.25,
      kind: 'output',
    });
  }
  if (buildingType === 'wind' && techSet.has('aero_blades')) {
    bonuses.push({
      source: 'tech_aero',
      label: 'Turbinas Aero (I+D)',
      multiplierBonus: 0.3,
      kind: 'output',
    });
  }
  if (buildingType === 'battery' && techSet.has('solid_state')) {
    bonuses.push({
      source: 'tech_solid',
      label: 'Estado Sólido (I+D)',
      multiplierBonus: 0.4,
      kind: 'storage',
    });
  }

  // Total additive bonus multiplier
  const totalBonus = bonuses.reduce((sum, b) => sum + b.multiplierBonus, 0);
  return {
    totalMultiplier: 1 + totalBonus,
    bonuses,
    linkedCoords,
  };
}
