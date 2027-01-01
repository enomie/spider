/** A crate to be carried. Its own space: x left, y up, z ahead of the one facing its back side. */
import type { Vector3 } from 'three';

export interface Crate {
  /** width, height, depth, meters */
  size: readonly [number, number, number];
  /** kilograms */
  mass: number;
  /** of its middle, in the world; whoever carries it moves it */
  position: Vector3;
  /** radians about the up axis */
  yaw: number;
}
