import { Quaternion, Vector3 } from 'three';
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

/** where a physics engine puts a capsule that stands on the y axis: its middle, turn and half length between the caps */
export function capsulePose({ from, to, radius }: Capsule) {
  const way = new Vector3().subVectors(to, from);
  const length = way.length();
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.divideScalar(length || 1));
  return { center: way.multiplyScalar(length / 2).add(from), rotation, halfLength: length / 2, radius };
}
