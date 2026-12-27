import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { growPlant, placeLeaves, placeOrgans, PLANT_PRESETS, type PresetName } from '../plants/core';
import { createImpostor } from '../plants/render/impostor';
import { KINDS, placementsOf, TILE_SIZE, VARIANTS, type Placement } from './forest-layout';
import { ORIGIN } from './suspension/shared/origin';

/** most pictures of one variant at once */
const CAPACITY = 1500;

/**
 * The far distance of the forest: one instanced picture per kind and variant, so a handful of draw calls whatever the
 * number of plants. Positions are absolute; the caller shifts `root` by the floating origin.
 */
export function createFarForest(
  renderer: WebGPURenderer,
  groundAt: (x: number, z: number) => number,
  isGone: (placement: Placement) => boolean = () => false,
) {
  const root = new Group();
  const meshes = new Map<string, InstancedMesh>();
  for (const kind of Object.keys(KINDS) as PresetName[]) {
    if (KINDS[kind].isSmall) continue;
    for (let variant = 0; variant < VARIANTS; variant++) {
      const definition = PLANT_PRESETS[kind];
      const mount = { point: new Vector3(), up: new Vector3(0, 1, 0), scale: KINDS[kind].scale };
      const nodes = growPlant(definition, variant + 1, mount);
      const { leafShape: shape, leafDroop: droop } = definition.settings;
      const leaves = placeLeaves(nodes, definition, variant + 1);
      const impostor = createImpostor(renderer, { nodes, bark: definition.shape.bark, organs: placeOrgans(nodes, definition, variant + 1), foliage: { leaves, shape, droop } });
      const mesh = new InstancedMesh(impostor.geometry, impostor.material, CAPACITY);
      mesh.count = 0;
      impostor.geometry.setAttribute('fade', new InstancedBufferAttribute(new Float32Array(CAPACITY), 1));
      // spread all around the creature, so culling the whole would never drop it
      mesh.frustumCulled = false;
      meshes.set(`${kind}:${variant}`, mesh);
      root.add(mesh);
    }
  }

  /** what stands on each tile; ground heights are costly to ask for again */
  const spots = new Map<string, { placement: Placement; y: number }[]>();
  const spotsOf = (x: number, z: number) => {
    const key = `${x}:${z}`;
    let list = spots.get(key);
    if (!list) {
      list = placementsOf(x, z).map((placement) => ({
        placement,
        y: groundAt(placement.x - ORIGIN.x, placement.z - ORIGIN.z),
      }));
      spots.set(key, list);
    }
    return list;
  };

  const matrix = new Matrix4();
  /** which tiles show pictures, and where their instances sit, as long as that set stays */
  let shown = '';
  const slots = new Map<string, { fade: number; list: [InstancedMesh, number][] }>();

  const markFades = (): void => {
    for (const mesh of meshes.values()) mesh.geometry.getAttribute('fade').needsUpdate = true;
  };

  return {
    root,
    /** refills on the next update, after a plant has gone or come back */
    invalidate(): void {
      shown = '';
    },
    /**
     * Refills the pictures when the creature changes tile or `isChanged`. `fadeOf` gives how a tile's pictures show
     * (see `ditherMask`), null for not at all.
     */
    update(atX: number, atZ: number, range: number, fadeOf: (x: number, z: number) => number | null, isChanged: boolean) {
      if (shown && !isChanged && shown.startsWith(`${atX}:${atZ}|`)) return;
      const tiles: { x: number; z: number; key: string; fade: number }[] = [];
      for (let x = atX - range; x <= atX + range; x++) {
        for (let z = atZ - range; z <= atZ + range; z++) {
          const fade = fadeOf(x, z);
          if (fade !== null) tiles.push({ x, z, key: `${x}:${z}`, fade });
        }
      }
      const signature = `${atX}:${atZ}|${tiles.map(({ key }) => key).join()}`;
      // a dissolve changes only the fades, not which pictures stand where
      if (signature === shown) {
        let isFaded = false;
        for (const { key, fade } of tiles) {
          const slot = slots.get(key)!;
          if (slot.fade === fade) continue;
          slot.fade = fade;
          isFaded = true;
          for (const [mesh, index] of slot.list) mesh.geometry.getAttribute('fade').setX(index, fade);
        }
        if (isFaded) markFades();
        return;
      }
      shown = signature;
      slots.clear();
      for (const mesh of meshes.values()) mesh.count = 0;
      for (const { x, z, key, fade } of tiles) {
        const list: [InstancedMesh, number][] = [];
        slots.set(key, { fade, list });
        for (const { placement, y } of spotsOf(x, z)) {
          const mesh = meshes.get(`${placement.kind}:${placement.variant}`);
          // small plants have no pictures
          if (!mesh || mesh.count >= CAPACITY || isGone(placement)) continue;
          matrix.makeRotationY(placement.turn).setPosition(placement.x, y, placement.z);
          list.push([mesh, mesh.count]);
          mesh.geometry.getAttribute('fade').setX(mesh.count, fade);
          mesh.setMatrixAt(mesh.count++, matrix);
        }
      }
      for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true;
      markFades();
      for (const key of spots.keys()) {
        const [x, z] = key.split(':').map(Number) as [number, number];
        if (Math.max(Math.abs(x - atX), Math.abs(z - atZ)) > range + TILE_SIZE / 4) spots.delete(key);
      }
    },
  };
}
