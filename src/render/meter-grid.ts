/** Plain surface with lines one meter apart in world coordinates, so sizes read the same on every shape. */
import { Color, MeshStandardNodeMaterial } from 'three/webgpu';
import { color, float, fract, fwidth, max, mix, normalWorld, positionWorld, smoothstep, step, vec3 } from 'three/tsl';

/** half the width of a line, meters */
const LINE = 0.01;
/** a face turned this far toward an axis shows no lines of that axis: it would be filled by one */
const FACING = 0.9;

export function createMeterGrid(base: number, line: number = 0x1c2024): MeshStandardNodeMaterial {
  const toLine = fract(positionWorld.add(0.5)).sub(0.5).abs();
  const soft = max(fwidth(positionWorld), vec3(1e-4));
  const lines = float(1)
    .sub(smoothstep(vec3(LINE).sub(soft), vec3(LINE).add(soft), toLine))
    .mul(float(1).sub(step(FACING, normalWorld.abs())));
  const amount = max(lines.x, max(lines.y, lines.z));
  const material = new MeshStandardNodeMaterial({ roughness: 0.9 });
  material.colorNode = mix(color(new Color(base)), color(new Color(line)), amount);
  return material;
}
