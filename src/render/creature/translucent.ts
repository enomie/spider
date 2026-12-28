/**
 * Translucent skin: the view ray is followed through the part and gathers soft lobes and a gut there.
 * Both are computed in the geometry's own space, where a body node is a unit sphere and a segment close to a unit
 * cylinder along y, so no baked maps are needed and it follows every movement.
 */
import { Vector3, Color, MeshPhysicalNodeMaterial, type Node, type Texture } from 'three/webgpu';
import {
  cameraPosition,
  cameraViewMatrix,
  float,
  mix,
  modelWorldMatrixInverse,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionViewDirection,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { TranslucencyDefinition } from '../../shared/creature-definition';
import { backlightGlow, markedColor, reliefNormal, type Decoration } from './decoration';

/** samples along the view ray through the part */
const STEPS = 10;
/** soft lobes reaching almost to the skin, a little to the rear; shares of the part, `cut` is the noise range that becomes a lobe */
const LOBES = { centre: [0, -0.03, -0.1], stretch: [1, 1.1, 0.95], frequency: [3.4, 4.2, 2.4], cut: [-0.15, 0.45], density: 2.2 };
/** a winding tube along the part, just under the back; `drop` is its height */
const GUT = { drop: 0.48, wind: 0.14, waves: 6, radius: 0.24, length: 0.8, density: 3.5 };
const COLORS = { tissue: 0xc98a3c, lobes: 0x5a2c12, gut: 0x1e0c05, light: 0xff9a3c };
/** of a creature without its own translucency */
const DEFAULTS: TranslucencyDefinition = { pigment: 0.35, luster: 0.25 };
/** thin parts keep this much more of their own color, so they stay readable */
const SEGMENT_PIGMENT = 0.3;
/** surface from matte to lustrous */
const SURFACE = { roughness: [0.6, 0.48], clearcoat: [0.15, 1], clearcoatRoughness: [0.35, 0.05] } as const;
/** brightness of the gut against innards of an own color */
const GUT_SHADE = 0.35;
/** a thin part holds only one soft core along its axis */
const LEG_CORE = { radius: 0.8, density: 1.4, steps: 4 };
/** light through the part: strength against the sun and how fast the innards swallow it */
const THROUGH = { strength: 0.9, absorption: 2.2 };

type Vec3 = Node<'vec3'>;
type Float = Node<'float'>;

/** Length of the view ray from the surface through a unit sphere; with `axes` 0 on y it is a cylinder instead. */
function rayLength(origin: Vec3, ray: Vec3, axes: Vec3): Float {
  const from = origin.mul(axes);
  const along = ray.mul(axes);
  return from.dot(along).negate().mul(2).div(along.dot(along).max(1e-4)).clamp(0, 2.5);
}

/** How dense the lobes and the gut are at a place inside the part. Both fade out softly, so neither has an outline. */
function innardsAt(place: Vec3, axes: Vec3, isBody: boolean): { lobes: Float; gut: Float } {
  if (!isBody) {
    const core = smoothstep(float(LEG_CORE.radius), float(LEG_CORE.radius * 0.2), place.xz.length());
    return { lobes: float(0), gut: core.mul(LEG_CORE.density) };
  }
  const inPart = place.mul(axes);
  const reach = inPart.sub(vec3(...(LOBES.centre as [number, number, number]))).mul(vec3(...(LOBES.stretch as [number, number, number]))).length();
  const noise = mx_noise_float(place.mul(vec3(...(LOBES.frequency as [number, number, number]))));
  const lobes = smoothstep(float(LOBES.cut[0]!), float(LOBES.cut[1]!), noise).mul(smoothstep(float(1.02), float(0.72), reach));
  const course = vec2(place.z.mul(GUT.waves).sin().mul(GUT.wind), GUT.drop);
  const gut = smoothstep(float(GUT.radius), float(GUT.radius * 0.3), place.xy.sub(course).length()).mul(
    smoothstep(float(GUT.length), float(GUT.length * 0.5), place.z.abs()),
  );
  return { lobes: lobes.mul(LOBES.density), gut: gut.mul(GUT.density) };
}

export function createTranslucentMaterial(
  color: number,
  environment: Texture,
  decoration: Decoration,
  sunDirection: Vector3,
): MeshPhysicalNodeMaterial {
  const isBody = decoration.shape === 'body';
  const { pigment, luster, tissue: tissueColor, innards: innardsColor, light } = decoration.translucency ?? DEFAULTS;
  const between = ([matte, lustrous]: readonly [number, number]): number => matte + (lustrous - matte) * luster;
  const material = new MeshPhysicalNodeMaterial({
    roughness: between(SURFACE.roughness),
    clearcoat: between(SURFACE.clearcoat),
    clearcoatRoughness: between(SURFACE.clearcoatRoughness),
    envMap: environment,
  });
  const axes = isBody ? vec3(1, 1, 1) : vec3(1, 0, 1);
  const steps = isBody ? STEPS : LEG_CORE.steps;
  const camera = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const ray = positionGeometry.sub(camera).normalize() as unknown as Vec3;

  // front to back: what lies nearer hides what lies behind it, so the innards shift against each other
  const step = rayLength(positionGeometry, ray, axes).div(steps);
  const lobeColor = uniform(new Color(innardsColor ?? COLORS.lobes));
  const gutColor = uniform(innardsColor === undefined ? new Color(COLORS.gut) : new Color(innardsColor).multiplyScalar(GUT_SHADE));
  let clear: Float = float(1);
  let innards: Vec3 = vec3(0, 0, 0);
  for (let i = 0; i < steps; i++) {
    const { lobes, gut } = innardsAt(positionGeometry.add(ray.mul(step.mul(i + 0.5))) as unknown as Vec3, axes, isBody);
    const density = lobes.add(gut);
    const hidden = clear.mul(density.mul(step).negate().exp().oneMinus());
    innards = innards.add(mix(lobeColor, gutColor, gut.div(density.max(1e-4))).mul(hidden));
    clear = clear.sub(hidden);
  }

  const tissue = mix(uniform(new Color(tissueColor ?? COLORS.tissue)), markedColor(color, 'translucent', decoration), isBody ? pigment : pigment + (1 - pigment) * SEGMENT_PIGMENT);
  material.colorNode = tissue.mul(clear).add(innards);
  const relief = reliefNormal(normalView, decoration);
  if (relief) material.normalNode = material.clearcoatNormalNode = relief;

  const sun = cameraViewMatrix.mul(vec4(uniform(sunDirection), 0)).xyz.normalize();
  const against = positionViewDirection.negate().dot(sun).max(0).pow(2);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  const swallowed = clear.oneMinus().mul(THROUGH.absorption).negate().exp();
  const through = uniform(new Color(light ?? COLORS.light)).mul(swallowed.mul(against.add(rim.pow(3).mul(0.3))).mul(THROUGH.strength));
  material.emissiveNode = decoration.backlight ? through.add(backlightGlow(sunDirection, decoration.backlight, light).mul(swallowed)) : through;
  return material;
}
