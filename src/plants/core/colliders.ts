import type { Vector3 } from 'three';
import type { PlantNode } from './grow';

/** a solid piece of a plant for the host's physics */
export interface Capsule {
  from: Vector3;
  to: Vector3;
  radius: number;
}

/** the wood a creature can hold on to: every segment at least `minRadius` thick */
export function woodCapsules(nodes: readonly PlantNode[], minRadius: number): Capsule[] {
  return nodes.flatMap((node) => {
    if (node.parent < 0) return [];
    const radius = (node.radius + node.baseRadius) / 2;
    return radius < minRadius ? [] : [{ from: nodes[node.parent]!.position, to: node.position, radius }];
  });
}
