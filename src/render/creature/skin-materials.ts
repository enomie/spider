import { Color, Vector3, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node, type Texture } from 'three/webgpu';
import {
  cameraWorldMatrix, modelScale, mx_noise_float, mx_noise_vec3, normalView, normalWorld, positionLocal, positionViewDirection, positionWorld, sin, time,
  uniform, vec3,
} from 'three/tsl';
import { seeThrough } from '../../plants/render/translucent-volume';
import type { Skin } from '../../shared/creature-definition';
import { backlightGlow, markedColor, mottledColor, reliefNormal, type Decoration } from './decoration';
import { createTranslucentMaterial } from './translucent';

/** color shift of gloss: film thickness in nanometers, varied over the part */
const FILM_THICKNESS = { middle: 380, range: 90 };
/** how tightly the color shift keeps to the edges: the higher, the narrower the rim */
const RIM_FOCUS = 0.7;
/** share of the color shift seen head on */
const RIM_FLOOR = 0.4;
/** noise cells per meter */
const FILM_FREQUENCY = 7;
const PIT_FREQUENCY = 90;
/** how far pits tip the normal */
const PIT_DEPTH = 0.12;

export type SkinMaterial = MeshStandardNodeMaterial | MeshPhysicalNodeMaterial;

/** place on a part in meters, fixed to it: patterns match across parts and do not swim */
const measuredPlace = (): Node<'vec3'> => positionLocal.mul(modelScale);

/** Beetle gloss: a lacquer layer over a film that shifts color toward the edges, both reflecting the environment map. */
function glossMaterial(color: number, environment: Texture, place: Node<'vec3'>): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.28,
    metalness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    iridescenceIOR: 1.7,
    envMap: environment,
  });
  material.iridescenceThicknessNode = mx_noise_float(place.mul(FILM_FREQUENCY)).mul(FILM_THICKNESS.range).add(FILM_THICKNESS.middle);
  // a little where seen head on, full at grazing angles
  material.iridescenceNode = normalView.dot(positionViewDirection).saturate().oneMinus().pow(RIM_FOCUS).mul(1 - RIM_FLOOR).add(RIM_FLOOR);
  // pits only under the lacquer, which stays smooth
  material.normalNode = normalView.add(mx_noise_vec3(place.mul(PIT_FREQUENCY)).mul(PIT_DEPTH)).normalize();
  return material;
}

/** Hard, smooth armor with a sharp shine and a fine grain, opaque. */
function lacquerMaterial(color: number, environment: Texture, place: Node<'vec3'>): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.45,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMap: environment,
    envMapIntensity: 0.6,
  });
  material.normalNode = grainedNormal(place);
  return material;
}

/** grain of a satin shell: cells per meter and how far they tip the normal; coarse and shallow, so it never glitters */
const SATIN_GRAIN = { frequency: 60, depth: 0.09 };

/** A shell that is neither polished nor dull: one broad, weak shine over a fine grain. */
function satinMaterial(color: number, environment: Texture, place: Node<'vec3'>): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({ color, roughness: 0.62, envMap: environment, envMapIntensity: 0.35 });
  material.normalNode = normalView.add(mx_noise_vec3(place.mul(SATIN_GRAIN.frequency)).mul(SATIN_GRAIN.depth)).normalize();
  return material;
}

/** breaks up the shine under the lacquer, so it does not look like plastic */
export const grainedNormal = (place: Node<'vec3'> = measuredPlace()) => normalView.add(mx_noise_vec3(place.mul(PIT_FREQUENCY)).mul(PIT_DEPTH)).normalize();

/** metallic flakes of car paint: cells per meter and how far they tip the normal */
const FLAKES = { frequency: 320, depth: 0.05 };
/** brushed metal: noise stretched along the part, and how much it changes the roughness */
const BRUSH = { across: 260, along: 8, roughness: 0.3, range: 0.16 };

/** Car paint: a metallic color coat under a mirror-smooth clear coat. */
function enamelMaterial(color: number, environment: Texture, place: Node<'vec3'>): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.32,
    metalness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMap: environment,
    envMapIntensity: 1.1,
  });
  // flakes only under the clear coat
  material.normalNode = normalView.add(mx_noise_vec3(place.mul(FLAKES.frequency)).mul(FLAKES.depth)).normalize();
  return material;
}

/** Bare metal with fine brush marks. */
function metalMaterial(color: number, environment: Texture, place: Node<'vec3'>): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({ color, metalness: 1, envMap: environment, envMapIntensity: 1.3 });
  material.roughnessNode = mx_noise_float(place.mul(vec3(BRUSH.across, BRUSH.along, BRUSH.across))).mul(BRUSH.range).add(BRUSH.roughness);
  return material;
}

/** Dark coated glass of a lens, with a colored reflex. */
export function createLensMaterial(environment: Texture): MeshPhysicalNodeMaterial {
  return new MeshPhysicalNodeMaterial({
    color: 0x06101c,
    roughness: 0.05,
    metalness: 0.4,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    iridescence: 1,
    iridescenceIOR: 1.6,
    envMap: environment,
  });
}

/** A cut gem inside a glass eye: mirroring facets whose color shifts with the view. */
export function createGemMaterial(color: number, environment: Texture): MeshPhysicalNodeMaterial {
  return new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.08,
    metalness: 0.9,
    iridescence: 1,
    iridescenceIOR: 1.9,
    envMap: environment,
    envMapIntensity: 2.2,
    flatShading: true,
  });
}

/** The clear shell of a glass eye: see-through, with hard reflections on every facet. */
export function createGlassShellMaterial(color: number, environment: Texture): MeshPhysicalNodeMaterial {
  return new MeshPhysicalNodeMaterial({
    color,
    roughness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0,
    envMap: environment,
    envMapIntensity: 2.5,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    flatShading: true,
  });
}

/** Soft skin with a light sheen at grazing angles; also what lies under fur and stands for it far away. */
function velvetMaterial(color: number): MeshPhysicalNodeMaterial {
  return new MeshPhysicalNodeMaterial({ color, roughness: 0.95, sheen: 1, sheenRoughness: 0.5, sheenColor: 0x8a7560 });
}

/** The material of a skin, with its decoration. */
export function createSkinMaterial(
  skin: Skin,
  color: number,
  roughness: number,
  environment: Texture,
  decoration: Decoration,
  sunDirection: Vector3,
  /** where the grain is measured; instanced parts know their size only per instance */
  place: Node<'vec3'> = measuredPlace(),
  partCamera?: Node<'vec3'>,
): SkinMaterial {
  if (skin === 'translucent') return createTranslucentMaterial(color, environment, decoration, sunDirection, partCamera, place);
  const material =
    skin === 'enamel'
      ? enamelMaterial(color, environment, place)
      : skin === 'metal'
        ? metalMaterial(color, environment, place)
        : skin === 'gloss'
      ? glossMaterial(color, environment, place)
      : skin === 'lacquer'
        ? lacquerMaterial(color, environment, place)
        : skin === 'satin'
          ? satinMaterial(color, environment, place)
        : skin === 'chitin'
          ? new MeshStandardNodeMaterial({ color, roughness })
        : velvetMaterial(color);
  const marked = markedColor(color, skin, decoration, place);
  // on top of the grain of the skin, and in the clear coat as well, or its shine stays flat
  const relief = reliefNormal((material.normalNode as typeof normalView | null) ?? normalView, decoration, place);
  if (relief) {
    material.normalNode = relief;
    if (material instanceof MeshPhysicalNodeMaterial) material.clearcoatNormalNode = reliefNormal(normalView, decoration, place);
  }
  material.colorNode = mottledColor(marked, decoration, place);
  if (decoration.backlight) material.emissiveNode = backlightGlow(sunDirection, decoration.backlight, decoration.translucency?.light);
  return material;
}

const ORB_INNARDS = { lobes: 0xa8956a, gut: 0x857250 };

/**
 * A glowing ball one can look into, as the fruits of the plant system are drawn, but opaque: the eyes of a creature
 * that has `eyeOrb`.
 */
export function createOrbMaterial(color: number, environment: Texture): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({ roughness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.1, envMap: environment });
  // a ball looks the same however it is turned, so its normal and the view ray of the world do for its own space
  const { clear, innards } = seeThrough({
    surface: normalWorld, ray: positionViewDirection.negate().transformDirection(cameraWorldMatrix), isBody: true,
    lobeColor: uniform(new Color(ORB_INNARDS.lobes)), gutColor: uniform(new Color(ORB_INNARDS.gut)),
  });
  const tint = uniform(new Color(color));
  material.colorNode = vec3(1).mul(clear).add(innards).mul(tint);
  const wave = sin(time.mul(1.6).add(positionWorld.y.mul(0.5))).mul(0.5).add(0.5);
  const rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(3);
  material.emissiveNode = tint.mul(clear.mul(wave.mul(0.4).add(0.3)).add(rim.mul(0.3)));
  return material;
}

/** Wet and dark, reflecting the sky: eyes and the points of fangs and claws. */
export function createWetMaterial(color: number, environment: Texture): MeshPhysicalNodeMaterial {
  return new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.15,
    metalness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMap: environment,
  });
}
