/**
 * A pack worn in the middle of the back, as data. Pack space: x left, y up, z ahead from the middle of the chest
 * bone, meters.
 */
import type { Triple } from './holdable';

export interface Backpack {
  /** its boxes: size (width, height, depth) and middle */
  shell: { size: Triple; at: Triple };
  /** a strip on its outside that shows the wearer's state */
  light?: { size: Triple; at: Triple };
  /** short tubes under it, narrowing downward */
  nozzles?: { top: number; bottom: number; length: number; at: readonly Triple[] };
}

export const JETPACK: Backpack = {
  shell: { size: [0.19, 0.24, 0.09], at: [0, -0.02, -0.155] },
  light: { size: [0.14, 0.022, 0.012], at: [0, 0.07, -0.204] },
  nozzles: { top: 0.032, bottom: 0.022, length: 0.05, at: [[-0.05, -0.165, -0.155], [0.05, -0.165, -0.155]] },
};
