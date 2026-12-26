import { Vector3 } from 'three';
import type { PlantNode } from './grow';
import type { PlantLeaf } from './leaves';

export interface GrownPlant {
  nodes: readonly PlantNode[];
  leaves: readonly PlantLeaf[];
}

const UP = new Vector3(0, 1, 0);

/** A copy of a plant grown at the origin, turned about the vertical and put at `point`; far cheaper than growing. */
export function movePlant({ nodes, leaves }: GrownPlant, point: Vector3, turn: number): GrownPlant {
  const rotate = (vector: Vector3) => vector.clone().applyAxisAngle(UP, turn);
  return {
    nodes: nodes.map((node) => ({ ...node, position: rotate(node.position).add(point) })),
    leaves: leaves.map((leaf) => ({
      ...leaf,
      position: rotate(leaf.position).add(point),
      outward: rotate(leaf.outward),
      along: rotate(leaf.along),
      direction: rotate(leaf.direction),
    })),
  };
}
