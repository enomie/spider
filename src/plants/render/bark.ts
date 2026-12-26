import { Color, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  atan, attribute, cos, float, mix, mx_noise_float, normalView, positionGeometry, positionLocal, positionView, sin,
  smoothstep, vec3,
} from 'three/tsl';

const BARK_DARK = new Color(0x3b2a1c);
const BARK_LIGHT = new Color(0x8a6c4c);
/** how often the ridges break per unit of length */
const BREAKS = 14;
/** depth of the furrows in world units */
const RELIEF = 0.012;

/**
 * Material of instanced plant parts. Per instance it reads `tint` (green and share of wood) and `along` (ridges around
 * the part, where it starts and how long it is along the grain). With `isTapered` it also narrows each instance toward
 * its top, around the line given by `segmentStart` and `segmentAxis`.
 */
export function createPlantMaterial({ isTapered }: { isTapered: boolean }): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.7 });
  const tint = attribute<'vec4'>('tint', 'vec4');
  const along = attribute<'vec3'>('along', 'vec3');

  if (isTapered) {
    const from = attribute<'vec4'>('segmentStart', 'vec4');
    const axis = attribute<'vec3'>('segmentAxis', 'vec3');
    const centre = from.xyz.add(axis.mul(positionGeometry.y));
    // `segmentStart.w` is the top radius relative to the base radius the instance matrix already has
    material.positionNode = mix(positionLocal, centre, positionGeometry.y.mul(float(1).sub(from.w)));
  }

  // ring coordinates make the pattern seamless around the stem and stretched along it
  const angle = atan(positionGeometry.x, positionGeometry.z);
  const pattern = vec3(
    cos(angle).mul(along.x),
    sin(angle).mul(along.x),
    along.y.add(positionGeometry.y.mul(along.z)).mul(BREAKS),
  ).toVarying();
  const noise = mx_noise_float(pattern).mul(0.7).add(mx_noise_float(pattern.mul(2.7)).mul(0.3));
  const height = smoothstep(-0.35, 0.35, noise);
  const wood = tint.w.toVarying();
  material.colorNode = mix(tint.xyz.toVarying(), mix(rgb(BARK_DARK), rgb(BARK_LIGHT), height), wood);

  // tilts the normal by the slope of the furrows, seen on screen
  const relief = height.mul(wood).mul(RELIEF);
  const stepX = positionView.dFdx();
  const stepY = positionView.dFdy();
  const acrossX = stepY.cross(normalView);
  const acrossY = normalView.cross(stepX);
  const area = stepX.dot(acrossX);
  const slope = area.sign().mul(acrossX.mul(relief.dFdx()).add(acrossY.mul(relief.dFdy())));
  material.normalNode = area.abs().mul(normalView).sub(slope).normalize();
  return material;
}

function rgb(color: Color): Node<'vec3'> {
  return vec3(color.r, color.g, color.b);
}
