import { Color, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  atan, attribute, cos, float, fwidth, mix, mx_noise_float, normalView, positionGeometry, positionLocal, positionView, sin,
  smoothstep, transformNormalToView, vec3,
} from 'three/tsl';
import type { BarkKind } from '../core';

interface Bark {
  dark: Color;
  light: Color;
  marks: number;
  /** of the parts that are not wood, from the older ones to the tips; green if left out */
  stem?: Color;
  young?: Color;
}

/** furrow and ridge color of each bark; `marks` is one for bark with dark dashes across instead of furrows */
export const BARKS: Record<BarkKind, Bark> = {
  brown: { dark: new Color(0x3b2a1c), light: new Color(0x8a6c4c), marks: 0 },
  birch: { dark: new Color(0x2a2824), light: new Color(0xe4e1d6), marks: 1 },
  pine: { dark: new Color(0x55301f), light: new Color(0xb5734a), marks: 0 },
  sand: { dark: new Color(0x7d6344), light: new Color(0xc2a477), marks: 0, stem: new Color(0xae9066), young: new Color(0xc6ac80) },
  umber: { dark: new Color(0x4a3824), light: new Color(0x8a7050), marks: 0, stem: new Color(0x7a6246), young: new Color(0x8f775a) },
};
/** how often the ridges break per unit of length */
const BREAKS = 14;
/** depth of the furrows in world units */
const RELIEF = 0.012;

/**
 * Material of instanced plant parts. Per instance it reads `tint` (green and share of wood), `barkDark` (with the
 * marks in `w`), `barkLight` and `along` (ridges around
 * the part, where it starts and how long it is along the grain). With `isTapered` it also narrows each instance toward
 * its top, around the line given by `segmentStart` and `segmentAxis`. With `isJointed` it instead stretches a ring at
 * `segmentStart` to one at the end of `segmentAxis`: `w` of the two are their radii, `joint0` and `joint1` their turns.
 */
export function createPlantMaterial(
  { isTapered, isJointed = false }: { isTapered: boolean; isJointed?: boolean },
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.7 });
  let surface = normalView;
  const tint = attribute<'vec4'>('tint', 'vec4');
  const along = attribute<'vec3'>('along', 'vec3');

  if (isJointed) {
    const from = attribute<'vec4'>('segmentStart', 'vec4');
    const axis = attribute<'vec4'>('segmentAxis', 'vec4');
    const flat = vec3(positionGeometry.x, 0, positionGeometry.z);
    const ring = (name: string) => {
      const turn = attribute<'vec4'>(name, 'vec4');
      return flat.add(turn.xyz.cross(turn.xyz.cross(flat).add(flat.mul(turn.w))).mul(2));
    };
    const around = mix(ring('joint0').mul(from.w), ring('joint1').mul(axis.w), positionGeometry.y);
    material.positionNode = from.xyz.add(axis.xyz.mul(positionGeometry.y)).add(around);
    // out from the axis of the very rings the shape is made of; the instance matrix would twist it
    surface = transformNormalToView(mix(ring('joint0'), ring('joint1'), positionGeometry.y).toVarying()).normalize();
    material.userData.plainNormal = surface;
  } else if (isTapered) {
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
  // how much of the pattern one pixel covers: far away it fades to the middle tone instead of flickering
  const detail = smoothstep(0.3, 1.2, fwidth(pattern).length()).oneMinus();
  const height = mix(float(0.5), smoothstep(-0.35, 0.35, noise), detail);
  const wood = tint.w.toVarying();
  const dark = attribute<'vec4'>('barkDark', 'vec4').toVarying();
  const light = attribute<'vec3'>('barkLight', 'vec3').toVarying();
  // short dashes that run around the stem
  const dashes = smoothstep(0.18, 0.3, mx_noise_float(pattern.mul(vec3(0.35, 0.35, 2.2)))).mul(detail);
  const bark = mix(mix(dark.xyz, light, height), mix(light, dark.xyz, dashes), dark.w);
  material.colorNode = mix(tint.xyz.toVarying(), bark, wood);

  // tilts the normal by the slope of the furrows, seen on screen
  const relief = height.mul(wood).mul(dark.w.oneMinus()).mul(RELIEF);
  const stepX = positionView.dFdx();
  const stepY = positionView.dFdy();
  const acrossX = stepY.cross(surface);
  const acrossY = surface.cross(stepX);
  const area = stepX.dot(acrossX);
  const slope = area.sign().mul(acrossX.mul(relief.dFdx()).add(acrossY.mul(relief.dFdy())));
  material.normalNode = area.abs().mul(surface).sub(slope).normalize();
  return material;
}
