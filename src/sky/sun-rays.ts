import { Vector3 } from 'three/webgpu';
import { atan, cameraPosition, dot, exp, max, positionWorld, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { setSunFrame } from './sun-frame';

/** angular radius of the real sun disc, radians */
export const SUN_RADIUS = 0.0093;
/** how far a ray reaches, and the glow around the disc, in disc radii */
const RAY_LENGTH = 3;
const GLOW_LENGTH = 1.2;
const COLOR = new Vector3(1, 0.92, 0.75);
/** waves around the disc: whole numbers, so they close without a seam, and speeds in radians per second */
const WAVES = [
  [7, 1.3],
  [12, -2.1],
  [19, 3.4],
] as const;

/**
 * Light of the short flickering rays and the glow around the sun disc, to be added to the sky. The sun may move:
 * call `update` before drawing.
 */
export function sunRays(sunDirection: Vector3, sunSize: number, strength: number) {
  const side = new Vector3();
  const rise = new Vector3();
  const update = (): void => setSunFrame(sunDirection, side, rise);
  update();

  const view = positionWorld.sub(cameraPosition).normalize();
  const x = dot(view, uniform(side));
  const y = dot(view, uniform(rise));
  const angle = atan(y, x);
  // distance from the sun in disc radii
  const distance = vec3(x, y, 0).length().div(SUN_RADIUS * sunSize);

  const [first, second, third] = WAVES.map(([count, speed]) => sin(angle.mul(count).add(time.mul(speed))));
  const wave = first!.add(second!).add(third!).div(3).mul(0.5).add(0.5);
  const rays = wave.pow(4).mul(exp(distance.div(-RAY_LENGTH))).mul(smoothstep(0.8, 1.4, distance));
  const glow = exp(distance.div(-GLOW_LENGTH)).mul(0.5);
  const isAhead = max(dot(view, uniform(sunDirection)), 0).sign();

  return { light: uniform(COLOR).mul(rays.mul(2.5).add(glow)).mul(isAhead).mul(strength), distance, isAhead, update };
}
