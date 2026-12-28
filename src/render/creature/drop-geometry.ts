import type { BufferGeometry } from 'three';
import { createDropGeometry, type DropShape } from '../../plants/render/drop-geometry';

// the shape lives with the plants, whose pod fruits use it too: they copy nothing from here
export { createDropGeometry, type DropDetail, type DropShape } from '../../plants/render/drop-geometry';

/** a claw at the end of a foot or toe: hooked, and even around its middle */
export const CLAW_SHAPE = { curve: 0.8, flat: 0 } as const;

/** the drop as a shape of the instance pool; proportions that round alike share their surface */
export function dropShape(shape: DropShape): { key: string; create(): BufferGeometry } {
  const ratio = Number(shape.ratio.toFixed(2));
  return {
    key: JSON.stringify(['drop', ratio, shape.curve, shape.flat, shape.teeth, shape.thin]),
    create: () => createDropGeometry({ ...shape, ratio }),
  };
}
