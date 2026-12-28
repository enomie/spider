import { Vector3, type Quaternion } from 'three';
import type { PlantNode } from './grow';
import type { PlantLeaf } from './leaves';
import type { PlantOrgan } from './organs';

export interface GrownPlant {
  nodes: readonly PlantNode[];
  leaves: readonly PlantLeaf[];
  organs?: readonly PlantOrgan[];
}

const UP = new Vector3(0, 1, 0);

/** A copy of a plant grown at the origin, turned about the vertical and put at `point`; far cheaper than growing. */
export function movePlant(plant: GrownPlant, point: Vector3, turn: number): GrownPlant {
  const rotate = (vector: Vector3) => vector.clone().applyAxisAngle(UP, turn);
  return mapPlant(plant, (position) => rotate(position).add(point), rotate);
}

/** A copy of a plant turned by `turn` about its point `about`, which then lies at `to`; for a piece that has fallen. */
export function turnPlant(plant: GrownPlant, about: Vector3, turn: Quaternion, to: Vector3): GrownPlant {
  const rotate = (vector: Vector3) => vector.clone().applyQuaternion(turn);
  return mapPlant(plant, (position) => rotate(position.clone().sub(about)).add(to), rotate);
}

function mapPlant(
  { nodes, leaves, organs = [] }: GrownPlant, place: (point: Vector3) => Vector3, rotate: (direction: Vector3) => Vector3,
): GrownPlant {
  return {
    nodes: nodes.map((node) => ({ ...node, position: place(node.position) })),
    leaves: leaves.map((leaf) => ({
      ...leaf,
      position: place(leaf.position),
      outward: rotate(leaf.outward),
      along: rotate(leaf.along),
      direction: rotate(leaf.direction),
    })),
    organs: organs.map((organ) => ({ ...organ, position: place(organ.position), direction: rotate(organ.direction) })),
  };
}
