import { DataTexture, LinearFilter, RedFormat, UnsignedByteType, Vector2, type Node } from 'three/webgpu';
import { bool, distance, float, mix, mx_cell_noise_float, mx_noise_float, select, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { paintSoil, SOIL_FADE, SOIL_MAP_OFFSET, SOIL_MAP_SIZE, SOIL_MAP_TEXELS, soilSpotsAround } from '../world/soil-map';

/** how far the noise frays the edge, in map values: coarse lobes and fine teeth */
const FRAY = [
  { size: 0.7, strength: 0.3 },
  { size: 0.16, strength: 0.16 },
] as const;
const DARK = vec3(0.09, 0.055, 0.03);
const LIGHT = vec3(0.24, 0.16, 0.09);
/** crumbs per meter */
const GRAIN = 28;

const data = new Uint8Array(SOIL_MAP_TEXELS * SOIL_MAP_TEXELS);
const map = new DataTexture(data, SOIL_MAP_TEXELS, SOIL_MAP_TEXELS, RedFormat, UnsignedByteType);
map.magFilter = map.minFilter = LinearFilter;
map.needsUpdate = true;
const center = uniform(new Vector2(NaN, NaN));
const focus = uniform(new Vector2());

/** whether the ground at an absolute position is bare soil; the edge is hard and frayed */
export function isSoil(position: Node<'vec2'>): Node<'bool'> {
  const away = smoothstep(SOIL_FADE.from, SOIL_FADE.to, distance(position, focus));
  const value = texture(map, position.sub(center).div(SOIL_MAP_SIZE).add(0.5)).r.sub(away);
  const frayed = FRAY.reduce<Node<'float'>>(
    (sum, { size, strength }) => sum.add(mx_noise_float(position.div(size)).mul(strength)),
    value,
  );
  // without the first test the noise would scatter soil far from any plant; it also spares the noise almost everywhere
  return select(value.greaterThan(0.15), frayed.greaterThan(0.5), bool(false));
}

/** crumbly browns */
export function soilColor(position: Node<'vec2'>): Node<'vec3'> {
  const crumbs = mx_cell_noise_float(position.mul(GRAIN));
  const clods = smoothstep(float(-0.4), float(0.4), mx_noise_float(position.div(0.45).add(vec2(5.3, 1.7))));
  return mix(DARK, LIGHT, crumbs.mul(0.55).add(clods.mul(0.45)));
}

/** call each frame with the absolute position of the creature */
export function updateSoil(x: number, z: number): void {
  focus.value.set(x, z);
  const at = center.value;
  if (Math.abs(x - at.x) <= SOIL_MAP_OFFSET && Math.abs(z - at.y) <= SOIL_MAP_OFFSET) return;
  at.set(x, z);
  paintSoil(data, x, z, soilSpotsAround(x, z));
  map.needsUpdate = true;
}
