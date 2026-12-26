import { attribute, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, uniform, varying, vec2, vec3 } from 'three/tsl';
import { Vector2, type Node } from 'three/webgpu';
import { isSoil, soilColor } from './soil';

/** floating origin, so the mottling stays fixed to the ground when the scene shifts */
export const groundOrigin = uniform(new Vector2());

/** absolute ground position of the fragment, meters */
export const groundPosition = positionWorld.xz.add(groundOrigin);

const FLAT = vec3(0.32, 0.44, 0.23);
const STEEP = vec3(0.19, 0.28, 0.17);
const ROAD = vec3(0.34, 0.32, 0.29);
/** slope (1 - normal.y) from which the ground has its darkest color */
const STEEP_SLOPE = 0.18;
/** spot size in meters and how much each octave changes the brightness */
const SPOTS = [
  { size: 23, strength: 0.28 },
  { size: 5.5, strength: 0.26 },
  { size: 1.3, strength: 0.16 },
  { size: 0.4, strength: 0.1 },
] as const;

const mottling = SPOTS.reduce<Node<'float'>>(
  (sum, { size, strength }, index) =>
    // each octave is moved aside, so their lattices do not line up
    sum.add(mx_noise_float(groundPosition.div(size).add(vec2(index * 17.3, index * 9.1))).mul(strength)),
  uniform(1),
);

/** color of the ground: lighter where flat, darker where steep, mottled; roads keep their own color */
export function groundColor(): Node<'vec3'> {
  const slope = smoothstep(0, STEEP_SLOPE, normalWorld.y.oneMinus());
  const grass = mix(FLAT, STEEP, slope).mul(mottling);
  const ground = isSoil(groundPosition).select(soilColor(groundPosition), grass);
  return mix(ground, ROAD, varying(attribute<'float'>('road', 'float')));
}
