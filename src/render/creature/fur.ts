import { Color, InstancedMesh, MeshStandardNodeMaterial, Vector3, type BufferGeometry, type Object3D } from 'three/webgpu';
import {
  float,
  instanceIndex,
  mix,
  modelScale,
  modelWorldMatrixInverse,
  mx_cell_noise_float,
  normalLocal,
  positionGeometry,
  positionLocal,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { backlightGlow, decorationKey, markedColor, mottledColor, type Decoration } from './decoration';
import { MAX_SHELLS, shellsAt, shellsFor } from './distance-level';

/** longest hair, meters */
const HAIR_LENGTH = 0.04;
/** hair length as a share of the thinnest half size of the part, so thin legs stay slim */
const HAIR_PER_THICKNESS = 0.6;
/** hair cells per meter */
const HAIR_DENSITY = 130;
/** how far gravity pulls a hair tip down, share of its length */
const DROOP = 0.35;
/** how far hair tips trail behind the movement at most, meters */
const MAX_TRAIL = 0.02;
/** share of the distance to the creature that the trail catches up per update */
const TRAIL_CATCH_UP = 0.25;
/** shares of the hairs that are dark or pale, and how far they take that tone */
const GRIZZLE = { dark: 0.22, light: 0.16, strength: 0.75 };
/** so tone and length of a hair are not tied to each other */
const TONE_OFFSET = 17.3;
/** brightness at the root and at the tip of a hair */
const SHADE = { root: 0.35, tip: 1.6 };

export interface FurCoat<Tone extends string> {
  /** covers a mesh in shells; `thickness` is its thinnest half size, `limit` the longest hair it may have */
  wear(mesh: Object3D, geometry: BufferGeometry, tone: Tone, thickness: number, decoration: Decoration, limit?: number): void;
  /** call after the creature moved; `viewpoint` sets the distance level */
  update(position: Vector3, viewpoint?: Vector3): void;
  dispose(): void;
}

/**
 * Shell texturing: each part's geometry drawn again in layers pushed out along the normal, noise cutting the hairs out
 * of each. Lengths are in meters, so parts of any scale wear the same fur. All parts of a creature share the materials.
 */
export function createFurCoat<Tone extends string>(colors: Record<Tone, number>, sunDirection: Vector3, scale = 1): FurCoat<Tone> {
  const longest = HAIR_LENGTH * scale;
  const density = HAIR_DENSITY / scale;
  const trail = uniform(new Vector3());
  const shellCount = uniform(MAX_SHELLS).onObjectUpdate(({ object }) => (object as InstancedMesh).count);
  const hairLength = uniform(longest).onObjectUpdate(({ object }) => object!.userData.hairLength as number);

  const createMaterial = (color: number, decoration: Decoration): MeshStandardNodeMaterial => {
    const material = new MeshStandardNodeMaterial({ color, roughness: 1 });
    // 1..0 from the outermost to the lowest shell: drawn outside in, so the covered ones fail the depth test unshaded
    const layer = shellCount.sub(instanceIndex.toFloat()).div(shellCount);
    // normal of the scaled part in meters, then back into the unit geometry
    const outward = normalLocal.div(modelScale).normalize().mul(layer.mul(hairLength)).div(modelScale);
    // world offsets into the space of the part; hairs bend more toward the tip
    const pull = trail.sub(vec3(0, hairLength.mul(DROOP), 0));
    const bend = modelWorldMatrixInverse.mul(vec4(pull, 0)).xyz.mul(layer.mul(layer));
    material.positionNode = positionLocal.add(outward).add(bend);

    // cells are fixed to the part, so the fur does not swim; each has its own hair length
    const hair = mx_cell_noise_float(positionGeometry.mul(modelScale).mul(density));
    material.maskNode = hair.greaterThan(layer.toVarying());
    let coat = mottledColor(markedColor(color, 'fur', decoration), decoration);
    if (decoration.mottling) {
      // every hair has its own tone, taken from its cell
      const tone = mx_cell_noise_float(positionGeometry.mul(modelScale).mul(density).add(TONE_OFFSET));
      const dark = uniform(new Color(decoration.mottling.dark));
      const light = uniform(new Color(decoration.mottling.light));
      const grizzled = mix(coat, dark, tone.lessThan(GRIZZLE.dark).select(float(GRIZZLE.strength), float(0)));
      coat = mix(grizzled, light, tone.greaterThan(1 - GRIZZLE.light).select(float(GRIZZLE.strength), float(0))) as unknown as typeof coat;
    }
    material.colorNode = coat.mul(mix(float(SHADE.root), float(SHADE.tip), layer.toVarying()));
    if (decoration.backlight) material.emissiveNode = backlightGlow(sunDirection, decoration.backlight).mul(layer.toVarying());
    return material;
  };

  const materials = new Map<string, MeshStandardNodeMaterial>();
  const worn: InstancedMesh[] = [];
  let lag: Vector3 | null = null;
  return {
    wear(mesh, geometry, tone, thickness, decoration, limit = longest) {
      const key = `${tone}/${decorationKey(decoration)}`;
      let material = materials.get(key);
      if (!material) materials.set(key, (material = createMaterial(colors[tone], decoration)));
      const shells = new InstancedMesh(geometry, material, MAX_SHELLS);
      shells.receiveShadow = true;
      shells.userData.hairLength = Math.min(longest, thickness * HAIR_PER_THICKNESS, limit);
      mesh.add(shells);
      worn.push(shells);
    },
    update(position, viewpoint) {
      lag ??= position.clone();
      lag.lerp(position, TRAIL_CATCH_UP);
      trail.value.subVectors(lag, position).clampLength(0, MAX_TRAIL * scale);
      const count = viewpoint ? shellsAt(viewpoint.distanceTo(position)) : MAX_SHELLS;
      for (const shells of worn) {
        shells.visible = count > 0;
        shells.count = shellsFor(count, (shells.userData.hairLength as number) / longest);
      }
    },
    dispose() {
      for (const shells of worn) {
        shells.removeFromParent();
        shells.dispose();
      }
      for (const material of materials.values()) material.dispose();
    },
  };
}
