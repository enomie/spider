/**
 * Turns the joints of one limb so that its end comes to a point, every joint within its range. Shared by getting up,
 * which aims the muscles this way, and the takeover.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { measureTurn, type RagdollPose, type RagdollSegment } from './ragdoll';
import { WORLD_UP } from './math';

/** rounds of reaching per call */
const ROUNDS = 4;
const X = new Vector3(1, 0, 0);

/** `turn` against the parent held within the joint's ranges, each widened by `give` radians */
export function clampTurn({ frame, joint }: RagdollSegment, turn: Quaternion, give: readonly number[] = [0, 0, 0]): Quaternion {
  const angles = measureTurn(frame.clone().invert().multiply(turn));
  const ranges = [joint.bend, joint.isHinge ? [0, 0] : joint.twist, joint.isHinge ? [0, 0] : joint.side] as const;
  const [bend, twist, side] = angles.map((angle, i) => MathUtils.clamp(angle, ranges[i]![0]! - give[i]!, ranges[i]![1]! + give[i]!)) as [number, number, number];
  const swing = Math.hypot(bend, side);
  const axis = swing > 1e-9 ? new Vector3(bend / swing, 0, side / swing) : X;
  return turn.copy(frame).multiply(new Quaternion().setFromAxisAngle(axis, swing)).multiply(new Quaternion().setFromAxisAngle(WORLD_UP, twist));
}

/**
 * `world` holds the segments and is written by `compose` from `turns`, which this changes. `give` widens the ranges of a
 * segment, for one that starts outside them.
 */
export function reachLimb(
  segments: readonly RagdollSegment[],
  chain: readonly number[],
  target: Vector3,
  world: readonly RagdollPose[],
  turns: (i: number) => Quaternion,
  compose: (i: number) => void,
  give?: (i: number) => readonly number[],
): void {
  const have = new Vector3();
  const want = new Vector3();
  const axis = new Vector3();
  const swing = new Quaternion();
  const last = world[chain.at(-1)!]!;
  for (let round = 0; round < ROUNDS; round++) {
    for (let j = chain.length - 1; j >= 0; j--) {
      const i = chain[j]!;
      const { start, orientation } = world[i]!;
      have.subVectors(last.end, start);
      want.subVectors(target, start);
      if (segments[i]!.joint.isHinge) {
        axis.copy(X).applyQuaternion(orientation);
        have.addScaledVector(axis, -have.dot(axis));
        want.addScaledVector(axis, -want.dot(axis));
      }
      if (have.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) continue;
      swing.setFromUnitVectors(have.normalize(), want.normalize());
      const parent = world[segments[i]!.parent]!.orientation;
      const turn = turns(i).copy(parent.clone().invert()).multiply(swing).multiply(orientation).normalize();
      clampTurn(segments[i]!, turn, give?.(i));
      for (let k = j; k < chain.length; k++) compose(chain[k]!);
    }
  }
}
