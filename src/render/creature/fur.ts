import { Color, InstancedMesh, MeshStandardNodeMaterial, Vector3, SkinnedMesh, Matrix4, type BufferGeometry, type Node, type Object3D } from 'three/webgpu';
import {
  attribute,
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
  /**
   * Covers parts that have no mesh of their own, such as joint balls and leg segments: `part` gives position, turn,
   * scale and visibility, `size` is that scale at rest. Parts of equal surface and size share one instanced mesh under
   * `root`. Returns what copies the shells of this part.
   */
  wearPart(root: Object3D, part: Object3D, geometry: BufferGeometry, tone: Tone, size: Vector3, thickness: number, decoration: Decoration): () => InstancedMesh;
  /**
   * Covers a skinned mesh. `geometry` shares its points but has smooth normals and a `hairLength` attribute in meters;
   * `color` is what the skin below shows, so the hairs take its marking.
   */
  wearSkin(skin: SkinnedMesh, geometry: BufferGeometry, color: Node<'vec3'>, grizzle?: { dark: number; light: number }): SkinnedMesh;
  /** puts the shells of those parts where they are now; call after placing them */
  place(): void;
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

  const partSize = uniform(new Vector3()).onObjectUpdate(({ object }) => object!.userData.size as Vector3);
  const perPart = uniform(MAX_SHELLS).onObjectUpdate(({ object }) => object!.userData.shells as number);

  const createMaterial = (color: number, decoration: Decoration, isPart = false): MeshStandardNodeMaterial => {
    const material = new MeshStandardNodeMaterial({ color, roughness: 1 });
    // 1..0 from the outermost to the lowest shell: drawn outside in, so the covered ones fail the depth test unshaded
    // the shells of the parts of one mesh follow each other part by part
    const count = isPart ? perPart : shellCount;
    const index = isPart ? instanceIndex.toFloat().mod(perPart) : instanceIndex.toFloat();
    const layer = count.sub(index).div(count);
    // meters per unit of the geometry
    const size = isPart ? partSize : modelScale;
    // world offsets into the space of the part; hairs bend more toward the tip
    const pull = trail.sub(vec3(0, hairLength.mul(DROOP), 0));
    const bend = modelWorldMatrixInverse.mul(vec4(pull, 0)).xyz.mul(layer.mul(layer));
    // an instance is already scaled here; a mesh of its own is not: normal in meters, then back into the unit geometry
    const outward = isPart
      ? normalLocal.normalize().mul(layer.mul(hairLength))
      : normalLocal.div(modelScale).normalize().mul(layer.mul(hairLength)).div(modelScale);
    material.positionNode = positionLocal.add(outward).add(bend);

    // cells are fixed to the part, so the fur does not swim; each has its own hair length
    const hair = mx_cell_noise_float(positionGeometry.mul(size).mul(density));
    material.maskNode = hair.greaterThan(layer.toVarying());
    let coat = mottledColor(markedColor(color, 'fur', decoration, positionGeometry.mul(size)), decoration, positionGeometry.mul(size));
    if (decoration.mottling) {
      // every hair has its own tone, taken from its cell
      coat = grizzled(coat, positionGeometry.mul(size).mul(density), decoration.mottling) as unknown as typeof coat;
    }
    material.colorNode = coat.mul(mix(float(SHADE.root), float(SHADE.tip), layer.toVarying()));
    if (decoration.backlight) material.emissiveNode = backlightGlow(sunDirection, decoration.backlight).mul(layer.toVarying());
    return material;
  };

  /** hairs of the grizzle tones mixed in, picked cell by cell */
  const grizzled = (coat: Node<'vec3'>, cells: Node<'vec3'>, tones: { dark: number; light: number }): Node<'vec3'> => {
    const tone = mx_cell_noise_float(cells.add(TONE_OFFSET));
    const dark = mix(coat, uniform(new Color(tones.dark)), tone.lessThan(GRIZZLE.dark).select(float(GRIZZLE.strength), float(0)));
    return mix(dark, uniform(new Color(tones.light)), tone.greaterThan(1 - GRIZZLE.light).select(float(GRIZZLE.strength), float(0))) as unknown as Node<'vec3'>;
  };

  /** the hairs of a skin differ in length from point to point, unlike those of a part */
  const createSkinShells = (color: Node<'vec3'>, tones?: { dark: number; light: number }): MeshStandardNodeMaterial => {
    const material = new MeshStandardNodeMaterial({ roughness: 1 });
    const layer = shellCount.sub(instanceIndex.toFloat()).div(shellCount);
    const length = attribute<'float'>('hairLength', 'float');
    const pull = trail.sub(vec3(0, length.mul(DROOP), 0));
    const bend = modelWorldMatrixInverse.mul(vec4(pull, 0)).xyz.mul(layer.mul(layer));
    // already bent with the skeleton at this point
    material.positionNode = positionLocal.add(normalLocal.normalize().mul(layer.mul(length))).add(bend);
    const cells = positionGeometry.mul(density);
    material.maskNode = mx_cell_noise_float(cells).greaterThan(layer.toVarying()).and(length.greaterThan(0));
    const coat = tones ? grizzled(color, cells, tones) : color;
    material.colorNode = coat.mul(mix(float(SHADE.root), float(SHADE.tip), layer.toVarying()));
    return material;
  };

  const materials = new Map<string, MeshStandardNodeMaterial>();
  const worn: (InstancedMesh | SkinnedMesh)[] = [];
  let lag: Vector3 | null = null;
  let level: number = MAX_SHELLS;
  const groups = new Map<string, { parts: Object3D[]; mesh: InstancedMesh; length: number }>();

  const materialFor = (tone: Tone, decoration: Decoration, isPart: boolean): MeshStandardNodeMaterial => {
    const key = `${tone}/${isPart ? 'part/' : ''}${decorationKey(decoration)}`;
    let material = materials.get(key);
    if (!material) materials.set(key, (material = createMaterial(colors[tone], decoration, isPart)));
    return material;
  };
  const shellMesh = (geometry: BufferGeometry, material: MeshStandardNodeMaterial, capacity: number, size: Vector3, length: number) => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData = { size, hairLength: length, shells: MAX_SHELLS };
    return mesh;
  };
  /** writes the shells of every shown part, one part after the other */
  const writeGroup = ({ parts, mesh, length }: { parts: readonly Object3D[]; mesh: InstancedMesh; length: number }): void => {
    const shells = level > 0 ? shellsFor(level, length / longest) : 0;
    let index = 0;
    for (const part of parts) {
      if (!part.visible) continue;
      part.updateMatrix();
      for (let i = 0; i < shells; i++) mesh.setMatrixAt(index++, part.matrix);
    }
    mesh.userData.shells = shells;
    mesh.count = index;
    mesh.visible = index > 0;
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    wear(mesh, geometry, tone, thickness, decoration, limit = longest) {
      const shells = new InstancedMesh(geometry, materialFor(tone, decoration, false), MAX_SHELLS);
      shells.receiveShadow = true;
      shells.userData.hairLength = Math.min(longest, thickness * HAIR_PER_THICKNESS, limit);
      mesh.add(shells);
      worn.push(shells);
    },
    wearSkin(skin, geometry, color, grizzle) {
      const material = createSkinShells(color, grizzle);
      materials.set(`skin/${material.uuid}`, material);
      const shells = new SkinnedMesh(geometry, material);
      shells.bind(skin.skeleton, new Matrix4());
      // one draw, a layer per instance
      shells.count = MAX_SHELLS;
      shells.receiveShadow = true;
      shells.frustumCulled = false;
      const hair = geometry.getAttribute('hairLength');
      let longestHair = 0;
      for (let i = 0; i < hair.count; i++) longestHair = Math.max(longestHair, hair.getX(i));
      shells.userData.hairLength = longestHair;
      skin.add(shells);
      worn.push(shells);
      return shells;
    },
    wearPart(root, part, geometry, tone, size, thickness, decoration) {
      const length = Math.min(longest, thickness * HAIR_PER_THICKNESS);
      const material = materialFor(tone, decoration, true);
      const key = `${material.uuid}/${geometry.uuid}/${size.toArray().map((value) => value.toFixed(4)).join()}`;
      let group = groups.get(key);
      if (!group) {
        group = { parts: [], mesh: shellMesh(geometry, material, MAX_SHELLS, size, length), length };
        groups.set(key, group);
        root.add(group.mesh);
      }
      group.parts.push(part);
      // room for one part more
      const capacity = group.parts.length * MAX_SHELLS;
      if (group.mesh.instanceMatrix.count < capacity) {
        group.mesh.removeFromParent();
        group.mesh.dispose();
        group.mesh = shellMesh(geometry, material, capacity, size, length);
        root.add(group.mesh);
      }
      return () => {
        const copy = shellMesh(geometry, material, MAX_SHELLS, size, length);
        const local = part.clone(false);
        local.position.set(0, 0, 0);
        local.visible = true;
        writeGroup({ parts: [local], mesh: copy, length });
        copy.position.copy(part.position);
        return copy;
      };
    },
    place() {
      for (const group of groups.values()) writeGroup(group);
    },
    update(position, viewpoint) {
      lag ??= position.clone();
      lag.lerp(position, TRAIL_CATCH_UP);
      trail.value.subVectors(lag, position).clampLength(0, MAX_TRAIL * scale);
      const count = viewpoint ? shellsAt(viewpoint.distanceTo(position)) : MAX_SHELLS;
      level = count;
      for (const shells of worn) {
        shells.visible = count > 0;
        shells.count = shellsFor(count, (shells.userData.hairLength as number) / longest);
      }
    },
    dispose() {
      for (const shells of worn) {
        shells.removeFromParent();
        if (shells instanceof InstancedMesh) shells.dispose();
      }
      for (const { mesh } of groups.values()) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      for (const material of materials.values()) material.dispose();
    },
  };
}
