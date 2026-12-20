import { GRID_SIZE, PARCEL_SIZE, TerrainType, Tile } from '../types/game';

/**
 * Deterministic 16×16 valley:
 * - Urban core 2×2 in the exact center (7,7)-(8,8)
 * - A winding river running north → south on the east flank
 * - Highland ridges (NW, SW, NE) plus a small ridge inside the starting area
 * - Three industrial blocks
 * - Only the central 8×8 (4 parcels of 4×4) is owned at the start; the rest must be purchased.
 */
export function generateMap(): Tile[][] {
  const riverSet = new Set<string>();
  for (let y = 0; y < GRID_SIZE; y++) {
    const x = Math.round(11 + 1.6 * Math.sin(y * 0.55));
    riverSet.add(`${x},${y}`);
    // widen the river in a few places so it reads as a real channel
    if (y % 4 === 1) riverSet.add(`${x + 1},${y}`);
  }

  const highlandSet = new Set<string>();
  const addBlob = (cx: number, cy: number, r: number) => {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (Math.hypot(x - cx, y - cy) <= r) highlandSet.add(`${x},${y}`);
      }
    }
  };
  addBlob(2, 2, 2.3); // NW ridge
  addBlob(2, 13, 2.0); // SW ridge
  addBlob(14.5, 2.5, 1.6); // NE ridge
  ['4,4', '5,4', '4,5'].forEach((k) => highlandSet.add(k)); // small ridge inside the starting zone

  const industrialSet = new Set(['5,10', '2,8', '14,12']);
  const citySet = new Set(['7,7', '8,7', '7,8', '8,8']);

  const firstParcel = 1;
  const lastParcel = 2;

  const grid: Tile[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const key = `${x},${y}`;
      let terrain: TerrainType = 'plains';
      if (citySet.has(key)) terrain = 'city';
      else if (riverSet.has(key)) terrain = 'river';
      else if (industrialSet.has(key)) terrain = 'industrial';
      else if (highlandSet.has(key)) terrain = 'highland';

      const px = Math.floor(x / PARCEL_SIZE);
      const py = Math.floor(y / PARCEL_SIZE);
      const owned = px >= firstParcel && px <= lastParcel && py >= firstParcel && py <= lastParcel;

      row.push({ x, y, terrain, building: null, owned });
    }
    grid.push(row);
  }
  return grid;
}
