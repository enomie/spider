import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Group, Vector3 } from 'three';
import { breakPlant, hitPlant, placeLeaves, placeOrgans, woodCapsules, type GrownPlant, type PlantNode } from '../plants/core';
import { createPlantField, type FieldPlant } from '../plants/render/plant-field';
import { GRAVITY } from '../shared/constants';
import { createPlantColliders } from './plant-colliders';
import { growTree, MIN_WOOD_RADIUS, TREES, type Tree } from './tree';

/** how much wider than grown the wood can be hit */
const MARGIN = 0.05;
/** how fast a broken piece starts to turn, radians per second, and what speeds it up */
const TOPPLE = { start: 0.25, pull: 2.5 };
/** turn a piece makes at least, radians */
const LEAST_TURN = 0.2;

type Look = Pick<FieldPlant, 'bark'> & { shape: NonNullable<FieldPlant['foliage']>['shape']; droop: number };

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
  break(): void;
}

/**
 * The trees of the spider world, standing on the ground `groundAt` reports. A shot breaks them; what comes off topples
 * and stays lying. Everything is a child of `root`, so the host moves `root` when the world moves its origin.
 */
export function createBreakableTrees(rapier: typeof RAPIER, world: RAPIER.World, groundAt: (x: number, z: number) => number) {
  const root = new Group();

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

  const stand = (plant: GrownPlant, look: Look): Standing => {
    const mesh = draw(plant, look);
    root.add(mesh.object);
    const colliders = solidify(plant.nodes);
    return {
      plant,
      look,
      dispose: () => {
        mesh.dispose();
        colliders.dispose();
      },
    };
  };

  const fell = ({ nodes, leaves, organs }: GrownPlant, look: Look, shotAlong: Vector3) => {
    const mesh = draw({ nodes, leaves, organs: organs ?? [] }, look);
    const start = nodes[0]!.position;
    // turns about the break
    const pivot = new Group();
    pivot.position.copy(start);
    mesh.object.position.copy(start).negate();
    pivot.add(mesh.object);
    root.add(pivot);

    // falls to the side its weight is on; a straight stem falls away from the shot
    const weight = nodes.reduce((sum, node) => sum.addScaledVector(node.position, node.radius ** 2), new Vector3());
    weight.divideScalar(nodes.reduce((sum, node) => sum + node.radius ** 2, 0)).sub(start);
    const aside = new Vector3(weight.x, 0, weight.z);
    if (aside.length() < 0.2 * weight.length()) aside.set(shotAlong.x, 0, shotAlong.z);
    if (aside.lengthSq() < 1e-6) aside.set(1, 0, 0);
    aside.normalize();
    const axis = new Vector3(aside.z, 0, -aside.x);
    const end = Math.max(LEAST_TURN, Math.PI / 2 - Math.atan2(weight.dot(aside), weight.y));

    // it lies on its thick wood; twigs may sink into the ground
    const thick = nodes.filter((node) => node.radius >= MIN_WOOD_RADIUS);
    const support = thick.length > 1 ? thick : nodes;
    const point = new Vector3();
    const placed = (node: PlantNode) => point.copy(node.position).sub(start).applyQuaternion(pivot.quaternion).add(pivot.position);
    const clearance = () =>
      Math.min(
        ...support.map((node) => {
          const { x, y, z } = placed(node);
          return y - node.radius - groundAt(x + root.position.x, z + root.position.z);
        }),
      );

    let angle = 0;
    let turnSpeed = TOPPLE.start;
    let fallSpeed = 0;
    let colliders: ReturnType<typeof solidify> | null = null;

    return {
      pivot,
      get isResting(): boolean {
        return colliders !== null;
      },
      highest: () => Math.max(...support.map((node) => placed(node).y)),
      lowest: () => Math.min(...support.map((node) => placed(node).y)),
      update(dt: number): boolean {
        if (colliders) return false;
        turnSpeed += TOPPLE.pull * Math.sin(Math.max(angle, LEAST_TURN)) * dt;
        angle = Math.min(end, angle + turnSpeed * dt);
        pivot.quaternion.setFromAxisAngle(axis, angle);
        fallSpeed += GRAVITY * dt;
        pivot.position.y -= fallSpeed * dt;
        const above = clearance();
        if (above <= 0) {
          pivot.position.y -= above;
          fallSpeed = 0;
        }
        if (angle < end || above > 0) return false;
        pivot.updateMatrix();
        colliders = solidify(nodes.map((node) => ({ ...node, position: placed(node).clone() })));
        return true;
      },
      dispose(): void {
        mesh.dispose();
        pivot.removeFromParent();
        colliders?.dispose();
      },
    };
  };

  const plantAll = (): Standing[] =>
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
          break: () => {
            const parts = breakPlant(tree.plant, hit.node);
            if (!parts || standing[index] !== tree) return;
            tree.dispose();
            standing[index] = stand(parts.stump, tree.look);
            fallen.push(fell(parts.piece, tree.look, direction));
            // makes the changed colliders visible to ray casts
            world.step();
          },
        };
      });
      return nearest;
    },
    update(dt: number): void {
      let hasLanded = false;
      for (const piece of fallen) hasLanded = piece.update(dt) || hasLanded;
      if (hasLanded) world.step();
    },
    heal(): void {
      for (const tree of standing) tree.dispose();
      for (const piece of fallen) piece.dispose();
      fallen = [];
      standing = plantAll();
      world.step();
    },
  };
}
