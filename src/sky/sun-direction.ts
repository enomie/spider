import { Vector3 } from 'three';

/** Unit vector toward the sun. Angles in degrees: elevation above the horizon, azimuth from +z toward +x. */
export function getSunDirection(elevation: number, azimuth: number): Vector3 {
  const up = (elevation * Math.PI) / 180;
  const around = (azimuth * Math.PI) / 180;
  return new Vector3(Math.cos(up) * Math.sin(around), Math.sin(up), Math.cos(up) * Math.cos(around));
}
