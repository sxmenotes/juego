import { GRID_SIZE, TerrainType, Tile } from '../types/game';

/**
 * Deterministic 10x10 scenic archipelago valley layout:
 * - Center 2x2 (4,4)-(5,5) is the Urban Core (city)
 * - Scenic diagonal river cutting smoothly along the right/south flank
 * - Two highland ridges for strategic Wind placement (+35%)
 * - Two industrial blocks along the southwest edge
 */
export function generateMap(): Tile[][] {
  const riverSet = new Set([
    '7,0', '7,1', '8,1', '8,2', '7,2', '7,3',
    '7,4', '7,5', '6,6', '7,6', '6,7', '6,8', '5,8', '5,9',
  ]);

  const highlandSet = new Set([
    '1,0', '2,0', '0,1', '1,1', '2,1', '1,2',
    '0,6', '0,7', '1,7', '1,8', '2,8', '2,9',
  ]);

  const industrialSet = new Set(['2,5', '3,7']);

  const citySet = new Set(['4,4', '5,4', '4,5', '5,5']);

  const grid: Tile[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const key = `${x},${y}`;
      let terrain: TerrainType = 'plains';
      if (citySet.has(key)) terrain = 'city';
      else if (riverSet.has(key)) terrain = 'river';
      else if (highlandSet.has(key)) terrain = 'highland';
      else if (industrialSet.has(key)) terrain = 'industrial';

      row.push({
        x,
        y,
        terrain,
        building: null,
      });
    }
    grid.push(row);
  }
  return grid;
}
