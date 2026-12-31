/** The surface laid over a skeleton, and what shapes it. */
import type { BodyColor } from './body-palette';

export type BoneWeights = readonly (readonly [segment: number, weight: number])[];

export interface BodyNetPoint {
  /** in the pose the net was made in */
  p: readonly [number, number, number];
  w: BoneWeights;
  /** a point of a seam ring, shared with another part: never moved or deleted */
  isLocked?: boolean;
}

export type BodyTriangle = readonly [number, number, number, BodyColor];

export interface BodyNet {
  points: readonly BodyNetPoint[];
  /** counter-clockwise seen from outside, then the color */
  triangles: readonly BodyTriangle[];
}

/** a form no bone gives, such as a brow: a tapered capsule in the pose the net is made in, x >= 0 */
export interface BodyForm {
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  radius: readonly [from: number, to: number];
  /** cut out of the volume instead of added to it */
  isHollow?: boolean;
}
