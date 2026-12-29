/**
 * The movement takes over from a lying or getting up body, one rule for all of them: the first pose shown is the one the
 * body is in. From there the trunk turns and rises and every joint turns toward what the movement aims at, no faster
 * than they can, while each limb keeps reaching for the foot the movement has for it; the feet themselves only move by
 * the steps of the step planner. What the movement does itself passes through on top.
 */
import { Quaternion, Vector3 } from 'three';
import type { LimbBody } from './limb';
import type { RagdollPose } from './ragdoll';

/** fastest the trunk turns and a joint turns, radians per second */
const [TRUNK_TURN, JOINT_TURN] = [3, 4];
/** fastest the trunk rises and travels, in lengths of the longest limb per second */
const TRAVEL = 1.5;
/** rounds of reaching for the foot per tick */
const ROUNDS = 4;
/** this near in meters and radians, a part is where the movement has it */
const [AT, TURNED] = [2e-3, 2e-2];

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

interface Part {
  /** against the parent, the root against the world */
  turn: Quaternion;
  place: Vector3;
  length: number;
}

export function createTakeover({ segments, limbs }: Pick<LimbBody, 'segments' | 'limbs'>, from: readonly RagdollPose[]) {
  const speed = TRAVEL * Math.max(...limbs.map((limb) => limb.length));
  const limbOf = new Set(limbs.flatMap((limb) => limb.segments));
  const inverse = new Quaternion();

  const toParts = (poses: readonly RagdollPose[]): Part[] =>
    poses.map(({ start, end, orientation }, i) => {
      const above = segments[i]!.parent;
      const parent = above < 0 ? undefined : poses[above]!;
      if (!parent) return { turn: orientation.clone(), place: start.clone(), length: start.distanceTo(end) };
      inverse.copy(parent.orientation).invert();
      return {
        turn: inverse.clone().multiply(orientation),
        place: start.clone().sub(parent.start).applyQuaternion(inverse),
        length: start.distanceTo(end),
      };
    });

  const shown = toParts(from);
  let aimed: Part[] | undefined;
  /** parts that are where the movement has them follow it exactly */
  const caught = segments.map(() => false);
  const world: RagdollPose[] = from.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() }));

  /** parents come before their children */
  const compose = (i: number): void => {
    const { turn, place, length } = shown[i]!;
    const above = segments[i]!.parent;
    const parent = above < 0 ? undefined : world[above]!;
    const { start, end, orientation } = world[i]!;
    if (parent) {
      orientation.copy(parent.orientation).multiply(turn);
      start.copy(place).applyQuaternion(parent.orientation).add(parent.start);
    } else {
      orientation.copy(turn);
      start.copy(place);
    }
    end.copy(Y).applyQuaternion(orientation).multiplyScalar(length).add(start);
  };

  const axis = new Vector3();
  const have = new Vector3();
  const want = new Vector3();
  const swing = new Quaternion();
  /** turns the joints of one limb so that its end comes to `target`; hinges only about their axis */
  const reach = (chain: readonly number[], target: Vector3): void => {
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
        shown[i]!.turn.copy(inverse.copy(parent).invert()).multiply(swing).multiply(orientation).normalize();
        for (let k = j; k < chain.length; k++) compose(chain[k]!);
      }
    }
  };

  const before = segments.map(() => new Quaternion());

  return {
    /** all of it is where the movement has it */
    get isDone() {
      return caught.every(Boolean);
    },
    /** the pose to show `dt` seconds on, with the movement at `aim`; without time, the pose it started from */
    step(dt: number, aim: readonly RagdollPose[]): RagdollPose[] {
      const next = toParts(aim);
      if (dt > 0) {
        const previous = aimed ?? next;
        const isTrunkThere = segments.every(({ parent }, i) => parent >= 0 || caught[i]);
        next.forEach(({ turn, place, length }, i) => {
          const part = shown[i]!;
          const isRoot = segments[i]!.parent < 0;
          before[i]!.copy(part.turn);
          part.length = length;
          if (!caught[i]) {
            const moved = previous[i]!.place.distanceTo(place);
            const most = speed * dt + moved;
            part.place.add(have.subVectors(place, part.place).clampLength(0, most));
            const turned = previous[i]!.turn.angleTo(turn);
            // a limb turns at half its speed toward the shape, the rest is left for reaching
            part.turn.rotateTowards(turn, (isRoot ? TRUNK_TURN : limbOf.has(i) ? JOINT_TURN / 2 : JOINT_TURN) * dt + turned);
          }
        });
        segments.forEach((_, i) => compose(i));
        if (!isTrunkThere) {
          for (const { segments: chain } of limbs) {
            if (chain.every((i) => caught[i])) continue;
            reach(chain, aim[chain.at(-1)!]!.end);
            // no joint faster than it can
            for (const i of chain) {
              const most = JOINT_TURN * dt + previous[i]!.turn.angleTo(next[i]!.turn);
              shown[i]!.turn.copy(swing.copy(before[i]!).rotateTowards(shown[i]!.turn, most));
            }
          }
        }
        next.forEach(({ turn, place }, i) => {
          const part = shown[i]!;
          const isRoot = segments[i]!.parent < 0;
          caught[i] ||= (isRoot || isTrunkThere) && part.turn.angleTo(turn) < TURNED && part.place.distanceTo(place) < AT;
          if (!caught[i]) return;
          part.turn.copy(turn);
          part.place.copy(place);
        });
        aimed = next;
      }
      segments.forEach((_, i) => compose(i));
      return world.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() }));
    },
    shift(x: number, z: number): void {
      const move = new Vector3(x, 0, z);
      segments.forEach(({ parent }, i) => {
        if (parent >= 0) return;
        shown[i]!.place.sub(move);
        aimed?.[i]!.place.sub(move);
      });
    },
  };
}
