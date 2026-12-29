/**
 * Turning over from the back, one and the same for every animal and the humanoid: each limb aims its end at a point
 * beside its own mount, seen from the trunk, and its muscles take it there. Front and hind limbs, on the side it rolls
 * towards and on the other one, have two aims each: into the first while the body follows, back into the second while
 * it falls back, so it works with the rotation it has. It rolls to where its center of mass already leans.
 */
import { Vector3 } from 'three';
import type { LimbBody } from './limb';
import type { RagdollPose } from './ragdoll';
import { reach } from './reach';

/** a ragdoll's muscles */
export interface Actuator {
  pose(): RagdollPose[];
  drive(angles: ReadonlyMap<number, readonly number[]>, strength: number, damping: number): void;
}

export interface TurnOverMoves {
  /**
   * Front under, front over, hind under, hind over ("under" on the side it rolls towards): where the end of a limb aims,
   * in limb lengths from its mount, outward, out of the back and toward the head.
   */
  groups: readonly { push: readonly number[]; draw: readonly number[] }[];
  /** of the muscles of the limbs, and of those of trunk and neck: body weights times a limb length per radian */
  strength: number;
  tone: number;
  /** seconds a stroke takes at least, and drawing back at most */
  stroke: number;
  draw: number;
}

const DONE = 0.8;
const PATIENCE = 2.5;
const PROGRESS = 0.05;
const TRIES = 8;
/** seconds from one aim of the muscles to the next */
const AIM = 1 / 30;
const DAMPING = 0.1;
const GRAVITY = 9.81;

export function createTurnOver({ segments, limbs, trunk: [trunk], facing }: LimbBody, actuator: Actuator, moves: TurnOverMoves) {
  const weight = segments.reduce((sum, { mass }) => sum + mass, 0) * GRAVITY;
  const inLimb = new Set(limbs.flatMap((limb) => limb.segments));
  /** trunk, neck and tail hold their rest shape */
  const rest = new Map(segments.flatMap(({ parent }, i) => (parent >= 0 && !inLimb.has(i) ? [[i, [0, 0, 0]] as const] : [])));
  let tries = 0;
  let [stroke, waited, since, best, last] = [0, 0, AIM, -1, -1];
  let isPushing = true;
  let first: 1 | -1 | undefined;
  const look = () => {
    const poses = actuator.pose();
    const body = poses[trunk!]!.orientation.clone().multiply(facing);
    const middle = poses[trunk!]!.start.clone().add(poses[trunk!]!.end).multiplyScalar(0.5);
    return {
      poses, body, middle,
      up: new Vector3(0, 1, 0).applyQuaternion(body).y,
      across: new Vector3(1, 0, 0).applyQuaternion(body),
    };
  };
  const centerOfMass = (poses: readonly RagdollPose[]) => {
    const sum = poses.reduce((at, { start, end }, i) => at.addScaledVector(start.clone().add(end), segments[i]!.mass / 2), new Vector3());
    return sum.divideScalar(weight / GRAVITY);
  };
  return {
    get up(): number {
      return look().up;
    },
    /** call before the ragdoll's update; false once it lies on its belly, or has tried long enough */
    update(dt: number): boolean {
      const { poses, body, middle, up, across } = look();
      if (up > DONE) return false;
      // the lower side, and where its weight already hangs
      first ??= centerOfMass(poses).sub(middle).dot(across.clone().setY(0)) - across.y * 0.1 > 0 ? 1 : -1;
      const rollSide = tries % 2 === 0 ? first : -first;
      waited = up > best + PROGRESS ? 0 : waited + dt;
      best = Math.max(best, up);
      if (waited > PATIENCE) {
        [waited, best] = [0, -1];
        if (++tries === TRIES) return false;
      }
      stroke += dt;
      const isRising = up > last;
      last = up;
      if (isPushing && stroke > moves.stroke && !isRising) [isPushing, stroke] = [false, 0];
      else if (!isPushing && stroke > 0.15 && (isRising || stroke > moves.draw)) [isPushing, stroke] = [true, 0];
      since += dt;
      if (since < AIM) return true;
      since = 0;
      for (const limb of limbs) {
        const { side, length } = limb;
        const group = moves.groups[(limb.isFront ? 0 : 2) + (side === rollSide ? 0 : 1)]!;
        const [out, above, ahead] = isPushing ? group.push : group.draw;
        const target = new Vector3(side * out!, above!, ahead!).multiplyScalar(length).applyQuaternion(body)
          .add(poses[limb.segments[0]!]!.start);
        const strength = moves.strength * weight * length;
        actuator.drive(reach(segments, poses, limb.segments, target), strength, strength * DAMPING);
      }
      const tone = moves.tone * weight * Math.max(...limbs.map(({ length }) => length));
      actuator.drive(rest, tone, tone * DAMPING);
      return true;
    },
  };
}
