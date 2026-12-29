/** The takeover of a creature of the kit: its movement's pose, from the pose its body got up to. */
import { Vector3 } from 'three';
import type { CreatureDefinition } from '../../shared/creature-definition';
import { createWriter, describeCreature } from '../creature-ragdoll';
import type { Surface } from '../surface';
import { createTakeover } from '../takeover';
import type { CreaturePose } from './types';

/** fastest what hangs on a body node without a joint of the ragdoll finds its shape, meters per second per unit size */
const SHAPE_SPEED = 0.5;

export function createCreatureTakeover(definition: CreatureDefinition, from: CreaturePose, surface: Surface) {
  const described = describeCreature(definition, from);
  const takeover = createTakeover(described.body, described.toPoses(from), surface);

  const inNode = (pose: CreaturePose, node: number, point: Vector3): Vector3 =>
    point.clone().sub(pose.bodyNodes[node]!).applyQuaternion(pose.bodyOrientations[node]!.clone().invert());
  /** antennae and the like, as they are in their node */
  const riding = described.chains.map((chain, i) =>
    described.appendages[i] ? null : from.appendages[i]!.points.map((point) => inNode(from, chain.definition.bodyNode, point)),
  );

  return {
    get isDone() {
      return takeover.isDone;
    },
    /** turns `pose`, as the movement has it, into what is shown `dt` seconds on */
    apply(pose: CreaturePose, dt: number): void {
      const aim = described.toPoses(pose);
      const shapes = riding.map((own, i) => {
        const node = described.chains[i]!.definition.bodyNode;
        return own?.map((point, j) =>
          point.add(inNode(pose, node, pose.appendages[i]!.points[j]!).sub(point).clampLength(0, SHAPE_SPEED * (definition.scale ?? 1) * dt)));
      });
      // wings and their cases go along with their node as the movement has them
      const write = createWriter(definition, described, pose);
      write(pose, takeover.step(dt, aim));
      shapes.forEach((shape, i) => {
        const node = described.chains[i]!.definition.bodyNode;
        shape?.forEach((point, j) => pose.appendages[i]!.points[j]!.copy(point).applyQuaternion(pose.bodyOrientations[node]!).add(pose.bodyNodes[node]!));
      });
    },
    shift(x: number, z: number): void {
      takeover.shift(x, z);
    },
  };
}
