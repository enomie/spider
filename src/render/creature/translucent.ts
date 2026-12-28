/**
 * Translucent skin: the view ray is followed through the part and gathers soft lobes and a gut there.
 * Both are computed in the geometry's own space, where a body node is a unit sphere and a segment close to a unit
 * cylinder along y, so no baked maps are needed and it follows every movement.
 */
import { Vector3, Color, MeshPhysicalNodeMaterial, type Node, type Texture } from 'three/webgpu';
import {
  cameraPosition,
  cameraViewMatrix,
  mix,
  modelWorldMatrixInverse,
  normalView,
  positionGeometry,
  positionViewDirection,
  uniform,
  vec4,
} from 'three/tsl';
import { seeThrough, type Vec3 } from '../../plants/render/translucent-volume';
import type { TranslucencyDefinition } from '../../shared/creature-definition';
import { backlightGlow, markedColor, reliefNormal, type Decoration } from './decoration';

const COLORS = { tissue: 0xc98a3c, lobes: 0x5a2c12, gut: 0x1e0c05, light: 0xff9a3c };
/** of a creature without its own translucency */
const DEFAULTS: TranslucencyDefinition = { pigment: 0.35, luster: 0.25 };
/** thin parts keep this much more of their own color, so they stay readable */
const SEGMENT_PIGMENT = 0.3;
/** surface from matte to lustrous */
const SURFACE = { roughness: [0.6, 0.48], clearcoat: [0.15, 1], clearcoatRoughness: [0.35, 0.05] } as const;
/** brightness of the gut against innards of an own color */
const GUT_SHADE = 0.35;
/** light through the part: strength against the sun and how fast the innards swallow it */
const THROUGH = { strength: 0.9, absorption: 2.2 };

export function createTranslucentMaterial(
  color: number,
  environment: Texture,
  decoration: Decoration,
  sunDirection: Vector3,
  /** the camera in the space of the unit geometry; instanced parts know their place only per instance */
  partCamera?: Node<'vec3'>,
  /** the surface in meters, for markings */
  measured?: Node<'vec3'>,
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
  const camera = partCamera ?? modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const ray = positionGeometry.sub(camera).normalize() as unknown as Vec3;

  const lobeColor = uniform(new Color(innardsColor ?? COLORS.lobes));
  const gutColor = uniform(innardsColor === undefined ? new Color(COLORS.gut) : new Color(innardsColor).multiplyScalar(GUT_SHADE));
  const { clear, innards } = seeThrough({ surface: positionGeometry, ray, isBody, lobeColor, gutColor });

  const tissue = mix(uniform(new Color(tissueColor ?? COLORS.tissue)), markedColor(color, 'translucent', decoration, measured), isBody ? pigment : pigment + (1 - pigment) * SEGMENT_PIGMENT);
  material.colorNode = tissue.mul(clear).add(innards);
  const relief = reliefNormal(normalView, decoration, measured);
  if (relief) material.normalNode = material.clearcoatNormalNode = relief;

  const sun = cameraViewMatrix.mul(vec4(uniform(sunDirection), 0)).xyz.normalize();
  const against = positionViewDirection.negate().dot(sun).max(0).pow(2);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  const swallowed = clear.oneMinus().mul(THROUGH.absorption).negate().exp();
  const through = uniform(new Color(light ?? COLORS.light)).mul(swallowed.mul(against.add(rim.pow(3).mul(0.3))).mul(THROUGH.strength));
  material.emissiveNode = decoration.backlight ? through.add(backlightGlow(sunDirection, decoration.backlight, light).mul(swallowed)) : through;
  return material;
}
