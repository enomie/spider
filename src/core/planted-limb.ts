/** Holds a planted limb on its foot while the body above it moves, starting from the joints of the tick before. */
import type { Quaternion, Vector3 } from 'three';
import { reachLimb } from './limb-reach';
import type { RagdollPose, RagdollSegment } from './ragdoll';

/** most calls of the reach, and the distance in meters at which the foot is held */
const [MOST, HELD] = [12, 1e-3];

/** True when the end of the limb is on `foot`; arguments as of `reachLimb`. */
export function pinLimb(
  segments: readonly RagdollSegment[],
  chain: readonly number[],
  foot: Vector3,
  world: readonly RagdollPose[],
  turns: (i: number) => Quaternion,
  compose: (i: number) => void,
  give?: (i: number) => readonly number[],
): boolean {
  const { end } = world[chain.at(-1)!]!;
  for (let call = 0; call < MOST && end.distanceTo(foot) > HELD; call++) reachLimb(segments, chain, foot, world, turns, compose, give);
  return end.distanceTo(foot) <= HELD;
}
