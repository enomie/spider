/** The glowing colors of a body net: they shine by themselves, and the status light follows the state of its wearer. */
import { Color, Float32BufferAttribute, type BufferGeometry, type MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, fract, mix, step, time, uniform } from 'three/tsl';
import { glowOf, STATUS_LOOKS, type BodyColor, type StatusState } from '../../shared/skeleton/body-palette';

type ColorNode = NonNullable<MeshStandardNodeMaterial['colorNode']>;

/** per corner: how strongly it glows, and whether it is part of the status light */
export function setGlowAttribute(geometry: BufferGeometry, colors: readonly BodyColor[], cornersPerColor: number): void {
  const values = colors.flatMap((name) => Array.from({ length: cornersPerColor }, () => [glowOf(name), name === 'statusLight' ? 1 : 0]).flat());
  geometry.setAttribute('glow', new Float32BufferAttribute(values, 2));
}

/** dresses a material whose geometry has the glow attribute; `base` is its color without the status light */
export function createBodyGlow(material: MeshStandardNodeMaterial, base: ColorNode) {
  const statusColor = uniform(new Color(STATUS_LOOKS.full.color));
  const blinks = uniform(0);
  const glow = attribute<'vec2'>('glow', 'vec2');
  const color = mix(base as ReturnType<typeof attribute<'vec3'>>, statusColor, glow.y);
  // dark half of the time while it blinks
  const lit = mix(float(1), step(0.5, fract(time.mul(3))), blinks.mul(glow.y));
  material.colorNode = color.mul(lit.mul(0.7).add(0.3));
  material.emissiveNode = color.mul(glow.x).mul(lit);
  return {
    set(state: StatusState): void {
      const look = STATUS_LOOKS[state];
      statusColor.value.setHex(look.color);
      blinks.value = look.isBlinking ? 1 : 0;
    },
  };
}
