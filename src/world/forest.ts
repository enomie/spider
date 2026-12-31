import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Group, Ray, Sphere, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { growPlant, hitPlant, movePlant, placeLeaves, placeOrgans, PLANT_PRESETS, thinPlant, woodCapsules, type GrownPlant } from '../plants/core';
import { plantFieldSteps, setFade, type FieldPlant, type PlantMesh } from '../plants/render/plant-field';
import type { createBreakableTrees, Look, TreeHit } from './breakable-trees';
import { KINDS, placementsOf, TILE_SIZE, type Placement } from './forest-layout';
import { createFarForest } from './forest-far';
import { createPlantColliders } from './plant-colliders';
import { ORIGIN } from './suspension/shared/origin';
import { MIN_WOOD_RADIUS } from './tree';
import { WORLD_UP } from '../core/math';

/**
 * Levels by the distance in tiles from the creature's tile: all of a plant, then thinned out, then only pictures.
 * A tile keeps its level for one tile more, so walking along a border does not rebuild.
 */
const NEAR = 1;
const MIDDLE = 2;
/** updates a change of level takes to dissolve */
const FADE_STEPS = 30;
const FAR = 10;
/** the middle level drops wood thinner than this and keeps one leaf of so many */
const MIDDLE_WOOD = 0.06;
const MIDDLE_STRIDE = 2;
/** plants closer than this to the creature are solid, meters; larger than a crown is wide */
const SOLID_WITHIN = 30;
/** milliseconds per frame spent on building tiles */
const BUILD_BUDGET = 2;
/** how far a shot reaches into the forest, meters, and how much wider than grown the wood can be hit */
const SHOT_RANGE = 100;
const MARGIN = 0.05;

/** takes a plant out of a field, if the field has it */
const hide = ({ field, indexOf }: Drawn, key: string): void => {
  const entry = indexOf.get(key);
  if (entry) field.hide(entry.index);
};

/** names a plant of the forest for good */
const keyOf = ({ x, z }: Placement): string => `${x}:${z}`;

/** a field of a tile, and where each of its plants sits in it */
interface Drawn {
  field: PlantMesh;
  indexOf: Map<string, { index: number; placement: Placement }>;
}

/** `stale` asks for a rebuild */
type Level = 'near' | 'middle' | 'stale';

interface Tile {
  x: number;
  z: number;
  level: Level;
  mesh: Drawn | null;
  /** the look the mesh replaces, while both show */
  old: Drawn | null;
  /** 0..1 of the dissolve */
  fade: number;
  /** on the way out, back to pictures */
  isLeaving: boolean;
  plants: { placement: Placement; colliders: ReturnType<typeof createPlantColliders> | null }[];
}

/**
 * An endless forest of the plant presets around the creature, standing on the ground `groundAt` reports. Without a
 * renderer there are no pictures for the far distance. A plant that is shot goes over to `breakable`, which draws it on
 * its own from then on.
 */
export function createForest(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  groundAt: (x: number, z: number) => number,
  renderer?: WebGPURenderer,
  buildBudget = BUILD_BUDGET,
  breakable?: ReturnType<typeof createBreakableTrees>,
) {
  const root = new Group();
  const tiles = new Map<string, Tile>();
  const grown = new Map<string, GrownPlant>();
  const thinned = new Map<string, GrownPlant>();
  /** plants handed over to `breakable`; they stay away however often their tile is built */
  const damaged = new Set<string>();
  const far = renderer ? createFarForest(renderer, groundAt, (placement) => damaged.has(keyOf(placement))) : null;
  if (far) root.add(far.root);

  /** one individual at the origin, grown once */
  const variantOf = ({ kind, variant }: Placement): GrownPlant => {
    const key = `${kind}:${variant}`;
    let plant = grown.get(key);
    if (!plant) {
      const definition = PLANT_PRESETS[kind];
      const seed = variant + 1;
      const mount = { point: new Vector3(), up: new Vector3(0, 1, 0), scale: KINDS[kind].scale };
      const nodes = growPlant(definition, seed, mount);
      grown.set(key, (plant = { nodes, leaves: placeLeaves(nodes, definition, seed), organs: placeOrgans(nodes, definition, seed) }));
    }
    return plant;
  };

  const thinOf = (placement: Placement): GrownPlant => {
    const key = `${placement.kind}:${placement.variant}`;
    let plant = thinned.get(key);
    if (!plant) thinned.set(key, (plant = thinPlant(variantOf(placement), MIDDLE_WOOD, MIDDLE_STRIDE)));
    return plant;
  };

  /** the plant of a placement, relative to the point (originX, originZ) of the world */
  const placed = (plant: GrownPlant, { x, z, turn }: Placement, originX: number, originZ: number): GrownPlant => {
    const y = groundAt(x - ORIGIN.x, z - ORIGIN.z);
    return movePlant(plant, new Vector3(x - originX, y, z - originZ), turn);
  };

  function* build(x: number, z: number, level: Level): Generator<void, Tile> {
    const placements = placementsOf(x, z);
    const indexOf: Drawn['indexOf'] = new Map();
    const isNear = level === 'near';
    const drawn = isNear ? placements : placements.filter(({ kind }) => !KINDS[kind].isSmall);
    const plants: FieldPlant[] = [];
    for (const placement of drawn) {
      const source = isNear ? variantOf(placement) : thinOf(placement);
      const { nodes, leaves, organs } = placed(source, placement, x * TILE_SIZE, z * TILE_SIZE);
      const { settings: { leafShape: shape, leafDroop: droop }, shape: { bark } } = PLANT_PRESETS[placement.kind];
      indexOf.set(keyOf(placement), { index: plants.length, placement });
      plants.push({ nodes, bark, organs, foliage: { leaves, shape, droop } });
      yield;
    }
    const mesh = plants.length > 0 ? yield* plantFieldSteps(plants, isNear ? {} : { hasBalls: false, sides: 5 }) : null;
    if (mesh) {
      for (const child of mesh.object.children) child.castShadow = isNear && !child.userData.isShadowless;
      root.add(mesh.object);
    }
    // also those shot while the tile was being built
    if (mesh) for (const key of damaged) hide({ field: mesh, indexOf }, key);
    return { x, z, level, mesh: mesh && { field: mesh, indexOf }, old: null, fade: 0, isLeaving: false, plants: placements.map((placement) => ({ placement, colliders: null })) };
  }

  /** the tile being built; its mesh shows once it is complete */
  let job: Generator<void, Tile> | null = null;

  /** shows the state of a tile's dissolve on its meshes */
  const applyFade = ({ mesh, old, fade, isLeaving }: Tile): void => {
    const shown = Math.max(fade, 1 / FADE_STEPS);
    if (mesh) setFade(mesh.field, isLeaving ? -shown : shown);
    if (old) setFade(old.field, -shown);
  };

  const remove = (tile: Tile): void => {
    tile.old?.field.dispose();
    tile.mesh?.field.dispose();
    for (const { colliders } of tile.plants) colliders?.dispose();
  };

  const sizes = new Map<GrownPlant, Sphere>();
  /** a sphere around a variant, to pass over plants a shot goes by */
  const boundsOf = (plant: GrownPlant): Sphere => {
    let sphere = sizes.get(plant);
    if (!sphere) {
      sphere = new Sphere().setFromPoints(plant.nodes.map((node) => node.position));
      sphere.radius += plant.nodes[0]!.radius + MARGIN;
      sizes.set(plant, sphere);
    }
    return sphere;
  };

  /** hands the plant over, if its tile still draws it */
  const release = (placement: Placement): void => {
    const key = keyOf(placement);
    const point = new Vector3(placement.x - ORIGIN.x, groundAt(placement.x - ORIGIN.x, placement.z - ORIGIN.z), placement.z - ORIGIN.z);
    const { settings: { leafShape: shape, leafDroop: droop }, shape: { bark } } = PLANT_PRESETS[placement.kind];
    const look: Look = { bark, shape, droop };
    damaged.add(key);
    for (const tile of tiles.values()) {
      for (const drawn of [tile.mesh, tile.old]) if (drawn) hide(drawn, key);
      for (const plant of tile.plants) {
        if (keyOf(plant.placement) !== key) continue;
        plant.colliders?.dispose();
        plant.colliders = null;
      }
    }
    far?.invalidate();
    breakable!.adopt(variantOf(placement), point, placement.turn, look);
  };

  return {
    root,
    /** whether no tile is waiting to be built */
    isBuilt: (): boolean => job === null,
    /** the first plant of the forest a shot meets, among those drawn as geometry */
    hit(origin: Vector3, direction: Vector3): TreeHit | null {
      if (!breakable) return null;
      const way = direction.clone().normalize();
      let nearest: { distance: number; point: Vector3; radius: number; placement: Placement } | null = null;
      for (const tile of tiles.values()) {
        for (const [key, { placement }] of tile.mesh?.indexOf ?? []) {
          if (damaged.has(key)) continue;
          const plant = variantOf(placement);
          const at = new Vector3(placement.x - ORIGIN.x, groundAt(placement.x - ORIGIN.x, placement.z - ORIGIN.z), placement.z - ORIGIN.z);
          // the shot as the variant at the origin sees it
          const ray = new Ray(
            origin.clone().sub(at).applyAxisAngle(WORLD_UP, -placement.turn),
            way.clone().applyAxisAngle(WORLD_UP, -placement.turn),
          );
          if (!ray.intersectsSphere(boundsOf(plant))) continue;
          const hit = hitPlant(plant.nodes, ray.origin, ray.direction, MARGIN);
          if (!hit || hit.distance > SHOT_RANGE || (nearest && hit.distance >= nearest.distance)) continue;
          nearest = {
            distance: hit.distance,
            point: hit.point.clone().applyAxisAngle(WORLD_UP, placement.turn).add(at),
            radius: plant.nodes[hit.node]!.baseRadius,
            placement,
          };
        }
      }
      if (!nearest) return null;
      const { placement, ...found } = nearest;
      return {
        ...found,
        strike: () => {
          if (damaged.has(keyOf(placement))) return null;
          release(placement);
          return breakable.hit(origin, direction)?.strike() ?? null;
        },
      };
    },
    /** takes every plant back; `breakable` drops its own copies */
    heal(): void {
      for (const tile of tiles.values()) {
        if ([...(tile.mesh?.indexOf.keys() ?? [])].some((key) => damaged.has(key))) tile.level = 'stale';
      }
      damaged.clear();
      far?.invalidate();
    },
    /** call every frame with the creature's local position; works on at most one tile per call, within its budget */
    update(localX: number, localZ: number): void {
      const x = localX + ORIGIN.x;
      const z = localZ + ORIGIN.z;
      const atX = Math.floor(x / TILE_SIZE);
      const atZ = Math.floor(z / TILE_SIZE);
      const away = (tile: { x: number; z: number }) => Math.max(Math.abs(tile.x - atX), Math.abs(tile.z - atZ));
      let isChanged = false;

      for (const [key, tile] of tiles) {
        const isOut = away(tile) > MIDDLE + 1;
        // without pictures to dissolve into it just goes
        if (isOut && !far) {
          remove(tile);
          tiles.delete(key);
          continue;
        }
        if (isOut && !tile.isLeaving) {
          tile.isLeaving = true;
          tile.fade = 0;
          isChanged = true;
        }
        if (tile.fade >= 1) continue;
        tile.fade = Math.min(1, tile.fade + 1 / FADE_STEPS);
        isChanged = true;
        if (tile.fade < 1) continue;
        tile.old?.field.dispose();
        tile.old = null;
        if (tile.isLeaving) {
          remove(tile);
          tiles.delete(key);
        }
      }

      // the closest tile that is missing or has the wrong level; its old mesh stays until the new one is there
      if (!job) {
        let next: { x: number; z: number; level: Level } | null = null;
        for (let dx = -MIDDLE; dx <= MIDDLE; dx++) {
          for (let dz = -MIDDLE; dz <= MIDDLE; dz++) {
            const spot = { x: atX + dx, z: atZ + dz };
            const distance = away(spot);
            const tile = tiles.get(`${spot.x}:${spot.z}`);
            const level: Level = distance <= NEAR ? 'near' : 'middle';
            const isRight = tile && (tile.level === level || (tile.level === 'near' && distance === NEAR + 1));
            if ((!isRight || tile.isLeaving) && (!next || distance < away(next))) next = { ...spot, level };
          }
        }
        if (next) job = build(next.x, next.z, next.level);
      }
      if (job) {
        const start = performance.now();
        let step = job.next();
        while (!step.done && performance.now() - start < buildBudget) step = job.next();
        if (step.done) {
          job = null;
          const tile = step.value;
          const key = `${tile.x}:${tile.z}`;
          const old = tiles.get(key);
          if (old) {
            // the old look dissolves; its plants keep their colliders
            old.old?.field.dispose();
            tile.old = old.mesh;
            tile.plants = old.plants;
          }
          tiles.set(key, tile);
          isChanged = true;
        }
      }

      for (const tile of tiles.values()) applyFade(tile);

      if (far) {
        // every tile without a mesh shows pictures, and they dissolve against the mesh that comes or goes
        const fadeOf = (tileX: number, tileZ: number): number | null => {
          const tile = tiles.get(`${tileX}:${tileZ}`);
          if (!tile) return 1;
          const shown = Math.max(tile.fade, 1 / FADE_STEPS);
          if (tile.isLeaving) return shown;
          return tile.fade < 1 && !tile.old ? -shown : null;
        };
        far.update(atX, atZ, FAR, fadeOf, isChanged);
        far.root.position.set(-ORIGIN.x, 0, -ORIGIN.z);
      }

      for (const tile of tiles.values()) {
        // the origin may have moved since the tile was built
        for (const mesh of [tile.mesh, tile.old]) {
          mesh?.field.object.position.set(tile.x * TILE_SIZE - ORIGIN.x, 0, tile.z * TILE_SIZE - ORIGIN.z);
        }
        for (const plant of tile.plants) {
          const isNear =
            !damaged.has(keyOf(plant.placement)) && Math.hypot(plant.placement.x - x, plant.placement.z - z) < SOLID_WITHIN;
          if (isNear && !plant.colliders) {
            const { nodes } = placed(variantOf(plant.placement), plant.placement, ORIGIN.x, ORIGIN.z);
            plant.colliders = createPlantColliders(rapier, world, woodCapsules(nodes, MIN_WOOD_RADIUS));
          } else if (!isNear && plant.colliders) {
            plant.colliders.dispose();
            plant.colliders = null;
          }
        }
      }
    },
  };
}
