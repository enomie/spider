/**
 * The walking code takes over a body lying belly down, one rule for all of them: the first pose shown is the one it is
 * in. From the first tick its trunk rises toward where the movement has it, only as far as planted feet reach, and its
 * feet walk there in two alternating sets. A limb the movement does not stand on holds the ground until it no longer
 * reaches it. No joint turns faster than it can.
 */
import { Quaternion, Vector3 } from 'three';
import type { LimbBody } from './limb';
import { clampTurn, reachLimb } from './limb-reach';
import { measureTurn, type RagdollPose } from './ragdoll';
import type { Surface } from './surface';
import { WORLD_UP } from './math';
import { GRAVITY } from '../shared/constants';

/** fastest the trunk turns and a joint turns, radians per second */
const [TRUNK_TURN, JOINT_TURN] = [3, 4];
/** fastest the trunk rises and travels, in lengths of the longest limb per second */
const TRAVEL = 1.5;
/** seconds one step takes, and its height in limb lengths */
const [STEP, LIFT] = [0.2, 0.2];
/** this near the ground, in limb lengths, the movement stands on the end of a limb */
const SUPPORT = 0.12;
/** share of its length a planted limb stretches to */
const STRETCH = 0.99;
/** this near its place under the movement, in limb lengths, a planted foot stays where it is */
const NEAR = 0.15;
/** seconds the trunk is held by its planted feet before it goes on anyway */
const PATIENCE = 0.3;
/** this near in meters and radians, a part is where the movement has it */
const [AT, TURNED] = [2e-3, 2e-2];


interface Part {
  /** against the parent, the root against the world */
  turn: Quaternion;
  place: Vector3;
  length: number;
}

export function createTakeover({ segments, limbs }: Pick<LimbBody, 'segments' | 'limbs'>, from: readonly RagdollPose[], surface: Surface) {
  const speed = TRAVEL * Math.max(...limbs.map((limb) => limb.length));
  const limbOf = new Set(limbs.flatMap((limb) => limb.segments));
  const inverse = new Quaternion();
  /** the last segment of each limb with all that hangs on it: none of that may go under the ground */
  const hanging = limbs.map((limb) => {
    const own = new Set([limb.segments.at(-1)!]);
    segments.forEach(({ parent }, i) => own.has(parent) && own.add(i));
    return [...own];
  });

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
    end.copy(WORLD_UP).applyQuaternion(orientation).multiplyScalar(length).add(start);
  };

  const have = new Vector3();
  const swing = new Quaternion();
  /** radians a joint turned like this is beyond its ranges */
  const excess = (i: number, turn: Quaternion): number[] => {
    const { frame, parent, joint } = segments[i]!;
    if (parent < 0) return [0, 0, 0];
    const angles = measureTurn(frame.clone().invert().multiply(turn));
    const ranges = [joint.bend, joint.isHinge ? [0, 0] : joint.twist, joint.isHinge ? [0, 0] : joint.side] as const;
    return angles.map((angle, k) => Math.max(0, ranges[k]![0]! - angle, angle - ranges[k]![1]!));
  };
  /** of each as it was taken over, closing up */
  const beyond = segments.map((_, i) => excess(i, shown[i]!.turn));
  const before = segments.map(() => new Quaternion());
  segments.forEach((_, i) => compose(i));

  const mountOf = (chain: readonly number[]): Vector3 => world[chain[0]!]!.start;

  /** each limb with the one of the two alternating sets it walks in: every other from the front, sides against each other */
  const steppers = limbs.map((limb) => {
    const own = limbs.filter((other) => other.side === limb.side).sort((a, b) => Number(b.isFront) - Number(a.isFront));
    return {
      limb, set: (own.indexOf(limb) + (limb.side < 0 ? 1 : 0)) % 2,
      foot: world[limb.segments.at(-1)!]!.end.clone(), target: new Vector3(), isSupport: true, isReleased: false,
      /** where it lifted, and the share of that step done */
      from: new Vector3(), swung: 1,
    };
  });
  let waited = 0;
  /** meters per second the trunk falls while nothing planted carries it */
  let falling = 0;

  /** a foot, or the trunk, this near over the ground lies on it */
  const gapUnder = (point: Vector3, radius: number): number => {
    const ground = surface.groundBelow(point, speed, speed * 4);
    return ground === null ? Infinity : point.y - radius - ground;
  };
  const isPlanted = ({ limb, foot, isSupport, swung }: (typeof steppers)[number]): boolean =>
    isSupport && swung >= 1 && gapUnder(foot, segments[limb.segments.at(-1)!]!.thickness[1]) < limb.length * SUPPORT;
  /** how far the trunk is over the ground */
  const trunkGap = (): number => Math.min(...segments.flatMap(({ parent, thickness }, i) =>
    parent < 0 ? [gapUnder(world[i]!.start, thickness[0]), gapUnder(world[i]!.end, thickness[0])] : []));

  /** where the feet go: under the ends the movement has, on the ground */
  const aimFeet = (aim: readonly RagdollPose[]): void => {
    for (const each of steppers) {
      const chain = each.limb.segments;
      const { end } = aim[chain.at(-1)!]!;
      const ground = surface.groundBelow(end, each.limb.length, each.limb.length * 2) ?? end.y;
      each.isSupport = end.y - ground < each.limb.length * SUPPORT;
      each.target.set(end.x, each.isSupport ? end.y : ground + segments[chain.at(-1)!]!.thickness[1], end.z);
    }
  };

  /** the alternating gait: one set steps to where the movement has it, the other stays planted */
  const walk = (dt: number): void => {
    const gap = (each: (typeof steppers)[number]): number =>
      each.isSupport && !each.limb.segments.every((i) => caught[i]) ? each.foot.distanceTo(each.target) / each.limb.length : 0;
    if (steppers.every((each) => each.swung >= 1)) {
      const worst = steppers.reduce((a, b) => (gap(b) > gap(a) ? b : a));
      if (gap(worst) > NEAR) {
        for (const each of steppers) if (each.set === worst.set && gap(each) > 0) [each.swung] = [0, each.from.copy(each.foot)];
      }
    }
    for (const each of steppers) {
      if (each.swung >= 1) continue;
      each.swung = Math.min(1, each.swung + dt / STEP);
      each.foot.lerpVectors(each.from, each.target, each.swung).y += Math.sin(Math.PI * each.swung) * each.limb.length * LIFT;
    }
  };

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
        aimFeet(aim);
        for (const give of beyond) give.forEach((angle, k) => (give[k] = Math.max(0, angle - JOINT_TURN * dt)));
        const isTrunkThere = segments.every(({ parent }, i) => parent >= 0 || caught[i]);
        const starts = steppers.map(({ limb, foot }) => mountOf(limb.segments).distanceTo(foot));
        segments.forEach((_, i) => before[i]!.copy(shown[i]!.turn));
        const places = shown.map(({ place }) => place.clone());
        // normal gravity, always: without a planted foot the trunk neither rises nor travels nor turns, it falls
        const isBorne = steppers.some(isPlanted);
        const gap = Math.max(0, trunkGap());
        falling = isBorne || gap <= AT ? 0 : falling + GRAVITY * dt;
        const drop = Math.min(gap, falling * dt);
        /** the whole body `share` of a tick on */
        const advance = (share: number): void => {
          next.forEach(({ turn, place, length }, i) => {
            const part = shown[i]!;
            const isRoot = segments[i]!.parent < 0;
            part.length = length;
            part.turn.copy(before[i]!);
            part.place.copy(places[i]!);
            if (caught[i]) return;
            const moved = previous[i]!.place.distanceTo(place);
            const turned = previous[i]!.turn.angleTo(turn);
            if (isRoot && !isBorne) {
              part.place.y -= drop;
            } else if (isRoot) {
              part.place.add(have.subVectors(place, part.place).clampLength(0, (speed * dt + moved) * share));
              part.turn.rotateTowards(turn, (TRUNK_TURN * dt + turned) * share);
            } else {
              part.place.add(have.subVectors(place, part.place).clampLength(0, speed * dt + moved));
              // a limb turns at half its speed toward the shape, the rest is left for reaching
              part.turn.rotateTowards(turn, (limbOf.has(i) ? JOINT_TURN / 2 : JOINT_TURN) * dt + turned);
            }
          });
          segments.forEach((_, i) => compose(i));
        };
        /** whether every planted limb the movement stands on still reaches its foot */
        const isCarried = (): boolean => steppers.every(({ limb, foot, isSupport }, k) =>
          !isSupport || steppers[k]!.swung < 1 || mountOf(limb.segments).distanceTo(foot) <= Math.max(limb.length * STRETCH, starts[k]!) + AT);
        let isHeld = true;
        for (const share of [1, 0.5, 0.25, 0]) {
          advance(share);
          isHeld = share === 0;
          if (isCarried()) break;
        }
        waited = isHeld ? waited + dt : 0;
        if (waited > PATIENCE) advance(1);
        walk(dt);
        // a foot that is not stepping does not stay up in the air either
        for (const each of steppers) {
          if (each.swung < 1) continue;
          const over = gapUnder(each.foot, segments[each.limb.segments.at(-1)!]!.thickness[1]);
          if (over > 0 && Number.isFinite(over)) each.foot.y -= Math.min(over, GRAVITY * dt * STEP);
        }
        if (!isTrunkThere) {
          for (const each of steppers) {
            const { limb: { segments: chain, length }, foot, isSupport } = each;
            if (chain.every((i) => caught[i])) continue;
            const ground = each.swung < 1 ? null : surface.groundBelow(foot, length, length * 2);
            if (ground !== null) {
              const rest = ground + segments[chain.at(-1)!]!.thickness[1];
              foot.y = Math.max(rest, foot.y);
            }
            each.isReleased ||= !isSupport && mountOf(chain).distanceTo(foot) > length;
            if (each.isReleased) foot.copy(aim[chain.at(-1)!]!.end);
            reachLimb(segments, chain, foot, world, (i) => shown[i]!.turn, compose, (i) => beyond[i]!);
          }
        }
        // no joint faster than it can, and none out of its range for longer than it takes to get back in
        segments.forEach(({ parent }, i) => {
          if (parent < 0 || caught[i]) return;
          // the movement may itself hold a joint further than the limp body gives
          const aimed = excess(i, next[i]!.turn);
          clampTurn(segments[i]!, shown[i]!.turn, beyond[i]!.map((angle, k) => Math.max(angle, aimed[k]!)));
          const most = JOINT_TURN * dt + previous[i]!.turn.angleTo(next[i]!.turn);
          shown[i]!.turn.copy(swing.copy(before[i]!).rotateTowards(shown[i]!.turn, most));
        });
        // what would be under the ground lifts the body onto it, hands and toes included; a foot point lies on it
        const sunk = Math.max(0, ...hanging.flat().map((i) => {
          const { end } = world[i]!;
          const ground = surface.groundBelow(end, speed, speed);
          return ground === null ? 0 : ground - end.y;
        }));
        const lift = Math.min(sunk, speed * dt);
        shown.forEach((part, i) => segments[i]!.parent < 0 && (part.place.y += lift));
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
      for (const { foot, from, target } of steppers) for (const point of [foot, from, target]) point.sub(move);
    },
  };
}
