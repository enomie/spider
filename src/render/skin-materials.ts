import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Texture } from 'three/webgpu';
import { modelScale, mx_noise_float, mx_noise_vec3, normalView, positionLocal, positionViewDirection } from 'three/tsl';
import type { Skin } from '../shared/creature-definition';
import { backlightGlow, markedColor, mottledColor, type Decoration } from './decoration';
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

/** Beetle gloss: a lacquer layer over a film that shifts color toward the edges, both reflecting the environment map. */
function glossMaterial(color: number, environment: Texture): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.28,
    metalness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    iridescenceIOR: 1.7,
    envMap: environment,
  });
  // in meters and fixed to the part: the pattern matches across parts and does not swim
  const place = positionLocal.mul(modelScale);
  material.iridescenceThicknessNode = mx_noise_float(place.mul(FILM_FREQUENCY)).mul(FILM_THICKNESS.range).add(FILM_THICKNESS.middle);
  // a little where seen head on, full at grazing angles
  material.iridescenceNode = normalView.dot(positionViewDirection).saturate().oneMinus().pow(RIM_FOCUS).mul(1 - RIM_FLOOR).add(RIM_FLOOR);
  // pits only under the lacquer, which stays smooth
  material.normalNode = normalView.add(mx_noise_vec3(place.mul(PIT_FREQUENCY)).mul(PIT_DEPTH)).normalize();
  return material;
}

/** Hard, smooth armor with a sharp shine and a fine grain, opaque. */
function lacquerMaterial(color: number, environment: Texture): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    color,
    roughness: 0.45,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMap: environment,
    envMapIntensity: 0.6,
  });
  material.normalNode = grainedNormal();
  return material;
}

/** breaks up the shine under the lacquer, so it does not look like plastic */
export const grainedNormal = () => normalView.add(mx_noise_vec3(positionLocal.mul(modelScale).mul(PIT_FREQUENCY)).mul(PIT_DEPTH)).normalize();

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
): SkinMaterial {
  if (skin === 'translucent') return createTranslucentMaterial(color, environment, decoration);
  const material =
    skin === 'gloss'
      ? glossMaterial(color, environment)
      : skin === 'lacquer'
        ? lacquerMaterial(color, environment)
        : skin === 'chitin'
          ? new MeshStandardNodeMaterial({ color, roughness })
        : velvetMaterial(color);
  const marked = markedColor(color, skin, decoration);
  // velvet lies under fur and stands for it far away
  material.colorNode = skin === 'velvet' || skin === 'fur' ? mottledColor(marked, decoration) : marked;
  if (decoration.backlight) material.emissiveNode = backlightGlow(decoration.backlight, decoration.translucency?.light);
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
