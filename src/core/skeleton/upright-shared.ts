/** What the parts of the upright walker share. */
import { Vector3 } from 'three';

export const RADIANS = Math.PI / 180;
export const UP = new Vector3(0, 1, 0);
/** how fast the pelvis, the arms and the feet follow, per second */
export const EASE = 14;
export const SIDES = ['Left', 'Right'] as const;
/** the deepest step down it takes, meters */
export const DROP = 0.5;
