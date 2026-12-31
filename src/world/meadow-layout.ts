import { MathUtils } from 'three';
import { createRandom } from '../plants/core';
import type { TuftKind } from '../plants/render/tufts';

/** edge of the cell that holds at most one tuft, meters */
const CELL_SIZE = 0.5;
/** size of the groups the tufts grow in, meters */
const GROUP_SIZE = 4;

export interface MeadowSpot {
  kind: TuftKind;
  /** absolute position */
  x: number;
  z: number;
  turn: number;
  size: number;
}

const hash = (x: number, z: number): number => Math.imul(x, 374761393) ^ Math.imul(z, 668265263);

/** how thickly a place is overgrown, 0..1, smooth over the groups */
function density(x: number, z: number): number {
  const [gx, gz] = [x / GROUP_SIZE, z / GROUP_SIZE];
  const [x0, z0] = [Math.floor(gx), Math.floor(gz)];
  const [tx, tz] = [MathUtils.smoothstep(gx - x0, 0, 1), MathUtils.smoothstep(gz - z0, 0, 1)];
  const at = (i: number, j: number) => createRandom(hash(i, j))();
  const near = at(x0, z0) * (1 - tx) + at(x0 + 1, z0) * tx;
  const far = at(x0, z0 + 1) * (1 - tx) + at(x0 + 1, z0 + 1) * tx;
  return near * (1 - tz) + far * tz;
}

/** the tufts within `radius` of an absolute position; the same ground always carries the same ones */
export function meadowAround(x: number, z: number, radius: number): MeadowSpot[] {
  const spots: MeadowSpot[] = [];
  const reach = Math.ceil(radius / CELL_SIZE);
  const [atX, atZ] = [Math.floor(x / CELL_SIZE), Math.floor(z / CELL_SIZE)];
  for (let i = atX - reach; i <= atX + reach; i++) {
    for (let j = atZ - reach; j <= atZ + reach; j++) {
      const random = createRandom(hash(i, j) ^ 0x6a09e667);
      const spot = { x: (i + random()) * CELL_SIZE, z: (j + random()) * CELL_SIZE };
      if (Math.hypot(spot.x - x, spot.z - z) > radius) continue;
      const thick = density(spot.x, spot.z);
      if (random() > thick * 1.5 - 0.15) continue;
      // cushions fill everywhere, the taller two keep to the thick places
      const pick = random();
      const kind: TuftKind = pick > thick * 0.7 ? 'cushion' : pick > thick * 0.25 ? 'arching' : 'panicle';
      spots.push({ ...spot, kind, turn: random() * Math.PI * 2, size: 0.75 + 0.45 * random() });
    }
  }
  return spots;
}
