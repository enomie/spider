import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Group, Vector3 } from 'three';
import { breakPlant, createFall, damagePlant, hitPlant, movePlant, turnPlant, placeLeaves, placeOrgans, woodCapsules, type Capsule, type GrownPlant, type PlantNode } from '../plants/core';
import { createPlantField, type FieldPlant } from '../plants/render/plant-field';
import { GRAVITY } from '../shared/constants';
import { createPlantColliders } from './plant-colliders';
import { createSplinters } from '../plants/render/splinters';
import { growTree, MIN_WOOD_RADIUS, TREES, type Tree } from './tree';
import { refreshColliders } from './refresh-colliders';

/** how much wider than grown the wood can be hit */
const MARGIN = 0.05;
/** chips that fly from a hit, and from the hit that breaks */
const CHIPS = { hit: 6, break: 24 };

export type Look = Pick<FieldPlant, 'bark'> & { shape: NonNullable<FieldPlant['foliage']>['shape']; droop: number };

/** a jagged end and the node it sits on */
type End = ReturnType<ReturnType<typeof createSplinters>['end']> & { on: Vector3 };

const woodOf = (nodes: readonly PlantNode[]) => nodes.filter((node) => node.radius >= MIN_WOOD_RADIUS);

interface Standing {
  plant: GrownPlant;
  look: Look;
  dispose(): void;
}

export interface FallenPiece {
  readonly isResting: boolean;
  /** heights of its wood above the start level */
  highest(): number;
  lowest(): number;
}

export interface TreeHit {
  distance: number;
  point: Vector3;
  /** of the wood that was hit */
  radius: number;
  /** one shot into the wood; if that broke it, the wood that came off, in world space */
  strike(): Capsule[] | null;
}

/**
 * The trees of the spider world, standing on the ground `groundAt` reports. A shot breaks them; what comes off topples
 * and stays lying. Everything is a child of `root`, so the host moves `root` when the world moves its origin.
 */
export function createBreakableTrees(rapier: typeof RAPIER, world: RAPIER.World, groundAt: (x: number, z: number) => number) {
  const root = new Group();
  const splinters = createSplinters(groundAt, { gravity: GRAVITY });
  root.add(splinters.root);

  const draw = ({ nodes, leaves, organs = [] }: GrownPlant, { bark, shape, droop }: Look) =>
    createPlantField([{ nodes, bark, organs, foliage: { leaves, shape, droop } }]);
  /** colliders sit in world space, which `root` is offset from after an origin shift */
  const solidify = (nodes: readonly PlantNode[]) =>
    createPlantColliders(
      rapier,
      world,
      woodCapsules(nodes, MIN_WOOD_RADIUS).map(({ from, to, radius }) => ({
        from: from.clone().add(root.position),
        to: to.clone().add(root.position),
        radius,
      })),
    );

  /** `ends` are the jagged ends earlier breaks have left on this tree */
  const stand = (plant: GrownPlant, look: Look, ends: End[] = []): Standing & { ends: End[] } => {
    const mesh = draw(plant, look);
    root.add(mesh.object);
    const colliders = solidify(plant.nodes);
    return {
      plant,
      look,
      ends,
      dispose: () => {
        mesh.dispose();
        colliders.dispose();
      },
    };
  };

  const fell = ({ nodes, leaves, organs }: GrownPlant, look: Look, shotAlong: Vector3) => {
    const piece = { nodes, leaves, organs: organs ?? [] };
    const mesh = draw(piece, look);
    const start = nodes[0]!.position;
    const fall = createFall(nodes, {
      groundAt: (x, z) => groundAt(x + root.position.x, z + root.position.z),
      push: shotAlong,
      gravity: GRAVITY,
      minRadius: MIN_WOOD_RADIUS,
    });
    // turns about the break
    const pivot = new Group();
    pivot.position.copy(start);
    mesh.object.position.copy(start).negate();
    pivot.add(mesh.object);
    root.add(pivot);
    // the jagged end of the piece turns with it
    const splintered = createSplinters(groundAt, { gravity: GRAVITY });
    splintered.end(new Vector3(), start.clone().sub(nodes[1]!.position), nodes[0]!.radius);
    pivot.add(splintered.root);

    let colliders: ReturnType<typeof solidify> | null = null;

    return {
      pivot,
      get isResting(): boolean {
        return fall.isResting;
      },
      highest: () => Math.max(...woodOf(nodes).map((node) => fall.place(node.position).y)),
      lowest: () => Math.min(...woodOf(nodes).map((node) => fall.place(node.position).y)),
      update(dt: number): boolean {
        if (fall.isResting) return false;
        const hasLanded = fall.update(dt);
        pivot.position.copy(fall.position);
        pivot.quaternion.copy(fall.turn);
        if (hasLanded) colliders = solidify(turnPlant(piece, fall.about, fall.turn, fall.position).nodes);
        return hasLanded;
      },
      dispose(): void {
        mesh.dispose();
        splintered.dispose();
        pivot.removeFromParent();
        colliders?.dispose();
      },
    };
  };

  const plantAll = () =>
    Object.values(TREES as Record<string, Tree>).map((tree) => {
      const nodes = growTree(tree, groundAt);
      const { leafShape: shape, leafDroop: droop } = tree.definition.settings;
      return stand(
        { nodes, leaves: placeLeaves(nodes, tree.definition, tree.seed), organs: placeOrgans(nodes, tree.definition, tree.seed) },
        { bark: tree.definition.shape.bark, shape, droop },
      );
    });

  let standing = plantAll();
  let fallen: ReturnType<typeof fell>[] = [];

  return {
    root,
    pieces: (): readonly FallenPiece[] => fallen,
    /** takes over a plant grown at the origin, standing at `point` of the world, so that it can break */
    adopt(plant: GrownPlant, point: Vector3, turn: number, look: Look): void {
      standing.push(stand(movePlant(plant, point.clone().sub(root.position), turn), look));
      refreshColliders(world);
    },
    /** the first standing wood a shot meets; broken pieces do not break again */
    hit(origin: Vector3, direction: Vector3): TreeHit | null {
      const local = origin.clone().sub(root.position);
      let nearest: TreeHit | null = null;
      standing.forEach((tree, index) => {
        const hit = hitPlant(tree.plant.nodes, local, direction, MARGIN);
        if (!hit || (nearest && hit.distance >= nearest.distance)) return;
        nearest = {
          distance: hit.distance,
          point: hit.point.clone().add(root.position),
          radius: tree.plant.nodes[hit.node]!.baseRadius,
          strike: () => {
            if (standing[index] !== tree) return null;
            const at = hit.point;
            const { plant, isBroken } = damagePlant(tree.plant, hit.node);
            tree.plant = plant;
            const { baseRadius, parent, position } = plant.nodes[hit.node]!;
            splinters.burst(at, direction, baseRadius, isBroken ? CHIPS.break : CHIPS.hit);
            const parts = isBroken ? breakPlant(plant, hit.node) : null;
            if (!parts) return null;
            const from = plant.nodes[parent]!.position;
            const end = { ...splinters.end(from, position.clone().sub(from), baseRadius), on: from };
            // the ends on wood that stays stay with it
            const ends = tree.ends.filter((other) => {
              if (parts.stump.nodes.some((node) => node.position === other.on)) return true;
              other.remove();
              return false;
            });
            tree.dispose();
            standing[index] = stand(parts.stump, tree.look, [...ends, end]);
            fallen.push(fell(parts.piece, tree.look, direction));
            // makes the changed colliders visible to ray casts
            refreshColliders(world);
            return woodCapsules(parts.piece.nodes, 0).map(({ from, to, radius }) => ({
              from: from.clone().add(root.position),
              to: to.clone().add(root.position),
              radius,
            }));
          },
        };
      });
      return nearest;
    },
    update(dt: number): void {
      let hasLanded = false;
      for (const piece of fallen) hasLanded = piece.update(dt) || hasLanded;
      if (hasLanded) refreshColliders(world);
      splinters.update(dt, root.position);
    },
    heal(): void {
      for (const tree of standing) tree.dispose();
      for (const piece of fallen) piece.dispose();
      fallen = [];
      splinters.clear();
      standing = plantAll();
      refreshColliders(world);
    },
  };
}
