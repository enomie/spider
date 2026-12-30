/**
 * Getting up, one rule for every body. Muscles work only to turn over: each tick the limbs are aimed by how the body
 * lies, until it is belly down and the movement takes over from the very pose it lies in. Design: `docs/GETTING_UP.md`.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { Limb, LimbBody } from './limb';
import { reachLimb } from './limb-reach';
import { measureTurn, type RagdollPose } from './ragdoll';

export interface Muscles {
  drive(angles: ReadonlyMap<number, readonly number[]>, torque: number): void;
  pose(): RagdollPose[];
}

export interface GetUpOptions {
  body: LimbBody;
  muscles: Muscles;
  /** the segments as the movement stands, anywhere: how the trunk lies to the up, its height and the joint angles are read */
  standing: readonly RagdollPose[];
  /** height of the ground under a point, looked for this far above and below it; null without ground */
  groundBelow: (point: Vector3, depth: number) => number | null;
}

/** most torque of a joint in body weights times the longest limb, shared by the limbs of one side; one for every body */
const MUSCLE = 3;
/** fastest a muscle moves its aim, radians per second: no limb is flung */
const RATE = 6;
/** nearly round: the back within this of the world's up (cosine), the limbs get under the body */
const NEARLY = Math.cos(Math.PI / 4);
/** belly down: the movement takes over */
const BELLY_DOWN = Math.cos(Math.PI / 6);
/** how near the ground a part of it touches it, share of the longest limb */
const CONTACT = 0.12;
/** how far the left of the trunk has to point up or down to choose the higher side anew (sine) */
const TILT = 0.3;
/** one push and draw, seconds for limbs a meter long, growing with the root of the length, and the share pushing */
const [PUMP, PUSHING] = [2.4, 0.65];
/** where a tip aims from its hip, shares of the limb length: out to its own side, out of the back (below 0: belly) */
const PUSH = [0.25, 1] as const;
const DRAW = [0.3, -0.3] as const;
/** reaching over: toward the pushing side, and above the hip */
const [OVER, ABOVE] = [0.8, 0.4];

export function createGetUp({ body: { segments, limbs, trunk, facing }, muscles, standing, groundBelow }: GetUpOptions) {
  const root = trunk[0]!;
  const reach = Math.max(...limbs.map((limb) => limb.length));
  const period = PUMP * Math.sqrt(reach);
  const height = standing[root]!.start.y - Math.min(...standing.map(({ start, end }) => Math.min(start.y, end.y)));
  const weight = segments.reduce((sum, { mass }) => sum + mass, 0) * GRAVITY;
  const isLimb = new Set(limbs.flatMap((limb) => limb.segments));
  const trunkOf = (poses: readonly RagdollPose[]): Quaternion => poses[root]!.orientation.clone().multiply(facing);
  /** +1 the left side pushes, -1 the right one; 0 not yet chosen */
  let pushing = 0;
  let time = 0;
  /** what each muscle aims at now: it follows the wanted angle at a bounded rate, so no limb is flung */
  const held = new Map<number, number[]>();
  const stoodTrunk = trunkOf(standing).invert();
  /** each tip from its hip as it stands, seen from the trunk */
  const stoodTips = limbs.map((limb) => standing[limb.segments.at(-1)!]!.end.clone().sub(standing[limb.segments[0]!]!.start).applyQuaternion(stoodTrunk));

  const isTouching = (poses: readonly RagdollPose[], parts?: readonly number[]): boolean =>
    poses.some(({ start, end }, i) => (!parts || parts.includes(i)) && [start, end].some((point) => {
      const ground = groundBelow(point, height * 2);
      return ground !== null && point.y - segments[i]!.thickness[0] - ground < reach * CONTACT;
    }));

  const isBellyDown = (poses: readonly RagdollPose[]): boolean =>
    new Vector3(0, 1, 0).applyQuaternion(trunkOf(poses)).y >= BELLY_DOWN && isTouching(poses, trunk);

  /** the joint aims that bring every limb's tip toward where its part in the turn puts it */
  const aimsOf = (poses: readonly RagdollPose[]): Map<number, number[]> => {
    const lies = trunkOf(poses);
    const left = new Vector3(1, 0, 0).applyQuaternion(lies);
    const back = new Vector3(0, 1, 0).applyQuaternion(lies);
    const higher = left.y > 0 ? 1 : -1;
    if (!pushing || Math.abs(left.y) > TILT) pushing = higher;
    const isDrawing = (time % period) / period > PUSHING;

    const world = poses.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() }));
    const inParent = segments.map(({ parent }) => (parent < 0 ? new Quaternion() : poses[parent]!.orientation.clone().invert()));
    const turns = segments.map((_, i) => inParent[i]!.clone().multiply(poses[i]!.orientation));
    const offsets = segments.map(({ parent }, i) => (parent < 0 ? new Vector3() : poses[i]!.start.clone().sub(poses[parent]!.start).applyQuaternion(inParent[i]!)));
    const compose = (i: number): void => {
      const { parent, length } = segments[i]!;
      const at = world[parent]!;
      world[i]!.start.copy(offsets[i]!).applyQuaternion(at.orientation).add(at.start);
      world[i]!.orientation.copy(at.orientation).multiply(turns[i]!);
      world[i]!.end.set(0, length, 0).applyQuaternion(world[i]!.orientation).add(world[i]!.start);
    };

    const targetOf = (limb: Limb): Vector3 => {
      const hip = poses[limb.segments[0]!]!.start;
      // nearly round: every limb gets under its hip as it stands and pushes the trunk level
      if (back.y >= NEARLY) return stoodTips[limbs.indexOf(limb)]!.clone().applyQuaternion(lies).add(hip);
      const at = ([side, up]: readonly [number, number]): Vector3 =>
        hip.clone().addScaledVector(left, limb.side * side * limb.length).addScaledVector(back, up * limb.length);
      // the two sides take turns: while one draws in, the other pushes instead of reaching over
      if (limb.side === pushing ? !isDrawing : isDrawing) return at(PUSH);
      if (limb.side === pushing) return at(DRAW);
      const toward = left.clone().multiplyScalar(pushing).setY(0).normalize();
      return hip.clone().addScaledVector(toward, OVER * limb.length).add(new Vector3(0, ABOVE * limb.length, 0));
    };

    // spine, neck and tail twist toward the roll: about the body's long axis, raising the pushing side
    const roll = new Vector3(0, 0, pushing).applyQuaternion(lies);
    const aims = new Map<number, number[]>(segments.flatMap((segment, i) => {
      if (segment.parent < 0 || segment.isCarried) return [];
      const along = new Vector3(0, 1, 0).applyQuaternion(poses[i]!.orientation).dot(roll);
      return [[i, [0, isLimb.has(i) ? 0 : segment.joint.twist[along > 0 ? 1 : 0], 0]]];
    }));
    for (const limb of limbs) {
      reachLimb(segments, limb.segments, targetOf(limb), world, (i) => turns[i]!, compose);
      for (const i of limb.segments) if (aims.has(i)) aims.set(i, measureTurn(segments[i]!.frame.clone().invert().multiply(turns[i]!)));
    }
    return aims;
  };

  return {
    get isStanding() {
      return isBellyDown(muscles.pose());
    },
    /** call before the ragdoll's update */
    update(dt: number): void {
      const poses = muscles.pose();
      // in the air it falls
      if (isBellyDown(poses) || !isTouching(poses)) return;
      time += dt;
      const aims = aimsOf(poses);
      for (const [i, wanted] of aims) {
        const { parent, frame } = segments[i]!;
        const now = held.get(i) ?? measureTurn(frame.clone().invert().multiply(poses[parent]!.orientation.clone().invert().multiply(poses[i]!.orientation)));
        const next = now.map((angle, k) => angle + MathUtils.clamp(wanted[k]! - angle, -RATE * dt, RATE * dt));
        held.set(i, next);
        aims.set(i, next);
      }
      // the limbs of one side share the weight
      muscles.drive(aims, (MUSCLE * weight * reach) / Math.max(1, limbs.length / 2));
    },
  };
}
