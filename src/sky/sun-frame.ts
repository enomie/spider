import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);
const OTHER = new Vector3(1, 0, 0);

/** Sets two unit vectors square to the sun direction and to each other, wherever the sun stands. */
export function setSunFrame(sunDirection: Vector3, side: Vector3, rise: Vector3): void {
  // straight above or below, another axis has to serve
  side.crossVectors(Math.abs(sunDirection.y) > 0.99 ? OTHER : UP, sunDirection).normalize();
  rise.crossVectors(sunDirection, side);
}
