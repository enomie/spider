/**
 * The walking code takes over a body lying belly down, one rule for all of them: the first pose shown is the one it is
 * in. It puts its hands and feet down in mirrored pairs with the steps of the step planner, its trunk levelling, and
 * then raises the trunk on the planted limbs toward where the movement has it, only as far as they reach. A limb the
 * movement does not stand on holds the ground until it no longer reaches it. No joint turns faster than it can.
 */
import { Quaternion, Vector3 } from 'three';
import type { LimbBody } from './limb';
import { clampTurn, reachLimb } from './limb-reach';
import { measureTurn, type RagdollPose } from './ragdoll';
import { createLimb, createStepper, liftFoot, swingFoot } from './step-planner';
import type { Surface } from './surface';
import { WORLD_UP } from './math';

/** fastest the trunk turns and a joint turns, radians per second */
const [TRUNK_TURN, JOINT_TURN] = [3, 4];
/** fastest the trunk rises and travels, in lengths of the longest limb per second */
const TRAVEL = 1.5;
/** seconds one step takes, and its height in limb lengths */
const [STEP, LIFT] = [0.22, 0.2];
/** this near the ground, in limb lengths, the movement stands on the end of a limb */
const SUPPORT = 0.12;
/** share of its length a planted limb stretches to */
const STRETCH = 0.99;
/** how steeply the trunk rises for it to stand upright */
const UPRIGHT = 0.5;
/** this near its foot, in limb lengths, a stepping limb is planted, and how straight the planted ones push the trunk up */
const [NEAR, PUSH] = [0.15, 0.75];
/** seconds the trunk waits for its limbs before it goes on anyway */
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

  /** each limb, with the pair it steps with: every other pair from the front, left and right together */
  const steppers = limbs.map((limb) => {
    const own = limbs.filter((other) => other.side === limb.side).sort((a, b) => Number(b.isFront) - Number(a.isFront));
    return {
      limb, group: own.indexOf(limb) % 2, stepper: createStepper(),
      foot: world[limb.segments.at(-1)!]!.end.clone(), target: new Vector3(), isSupport: true, isReleased: false,
      /** which of the two alternating sets it walks in while steered, where it lifted, and the share of that step done */
      set: (own.indexOf(limb) + (limb.side < 0 ? 1 : 0)) % 2, from: new Vector3(), swung: 1,
    };
  });
  const groups = Math.max(...steppers.map(({ group }) => group)) + 1;
  /** the pair stepping now; past the last one the trunk rises */
  let group = -1;
  let waited = 0;
  /** seconds the stepping pair has been down */
  let held = 0;
  /** the movement has started to travel: no more waiting, the feet walk after it */
  let isSteered = false;
  const mountOf = (chain: readonly number[]): Vector3 => world[chain[0]!]!.start;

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

  const step = (dt: number): void => {
    const stepping = steppers.filter((each) => each.group === group);
    const down = stepping.map((each) => {
      const { limb, stepper, foot, target } = each;
      const at = createLimb({ height: limb.length, sole: segments[limb.segments.at(-1)!]!.thickness[1], length: limb.length, most: 1e3, least: 0, clearance: limb.length * LIFT });
      at.joint.copy(mountOf(limb.segments));
      at.body.copy(at.joint);
      at.home.copy(target);
      at.place.copy(target);
      if (stepper.duration === 0) {
        liftFoot(stepper, STEP);
        stepper.liftoff.subVectors(foot, target);
      }
      const isDown = swingFoot(surface, stepper, foot, () => at, {
        dt, cadence: 1 / STEP, stance: 0, stepHeight: limb.length * LIFT, fastest: speed * 4, settle: AT * 4, isAwaited: false, isClearing: false,
      });
      return isDown || stepper.progress >= 1;
    });
    // planted once the limb itself is there, or has had the time to get as near as its joints let it
    const isThere = stepping.every(({ limb, foot }) => world[limb.segments.at(-1)!]!.end.distanceTo(foot) < limb.length * NEAR);
    held = down.every(Boolean) ? held + dt : 0;
    if (held > 0 && (isThere || held > PATIENCE)) [group, held] = [group + 1, 0];
  };

  /** the alternating gait while steered: one set steps to where the movement has it, the other stays planted */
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

  /** the trunk turned level on its belly, facing as the movement does: standing upright, pitched forward */
  const levelled = (aim: readonly RagdollPose[], root: number): Quaternion => {
    const middle = (isFront: boolean, side?: number): Vector3 => {
      const own = limbs.filter((limb) => limb.isFront === isFront && (side === undefined || limb.side === side));
      return own.reduce((sum, limb) => sum.addScaledVector(aim[limb.segments[0]!]!.start, 1 / own.length), new Vector3());
    };
    const along = middle(true).sub(middle(false));
    const turn = aim[root]!.orientation.clone();
    if (along.y / (along.length() || 1) < UPRIGHT) return turn;
    const left = limbs.reduce((sum, limb) => sum.addScaledVector(aim[limb.segments[0]!]!.start, limb.side), new Vector3()).setY(0).normalize();
    return new Quaternion().setFromAxisAngle(left, Math.PI / 2).multiply(turn);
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
        isSteered ||= next.some(({ place }, i) => segments[i]!.parent < 0 && Math.hypot(place.x - previous[i]!.place.x, place.z - previous[i]!.place.z) > AT / 4);
        if (isSteered) group = groups;
        if (group < 0) group = 0;
        if (group < groups) step(dt);
        const isRising = group >= groups;
        for (const give of beyond) give.forEach((angle, k) => (give[k] = Math.max(0, angle - JOINT_TURN * dt)));
        const isTrunkThere = segments.every(({ parent }, i) => parent >= 0 || caught[i]);
        const starts = steppers.map(({ limb, foot }) => mountOf(limb.segments).distanceTo(foot));
        segments.forEach((_, i) => before[i]!.copy(shown[i]!.turn));
        const places = shown.map(({ place }) => place.clone());
        const push = Math.min(...steppers.filter((each) => each.group < group)
          .map(({ limb, foot }) => foot.y + limb.length * PUSH - mountOf(limb.segments).y));
        const waiting = new Set(steppers.filter((each) => each.group > group).flatMap((each) => each.limb.segments));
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
            if (isRoot) {
              // pushed up by what is planted already: hands first, so the legs have room to get under it
              if (!isRising && group > 0) part.place.y += Math.min(Math.max(0, Math.min(push, place.y - part.place.y)), speed * dt * share);
              if (isRising) part.place.add(have.subVectors(place, part.place).clampLength(0, (speed * dt + moved) * share));
              part.turn.rotateTowards(isRising ? turn : levelled(aim, i), (TRUNK_TURN * dt + turned) * share);
            } else {
              part.place.add(have.subVectors(place, part.place).clampLength(0, speed * dt + moved));
              // a limb turns at half its speed toward the shape, the rest is left for reaching
              // one that waits for its turn keeps its shape, or it would stick out as it stands while the trunk lies
              if (waiting.has(i)) return;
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
          if ((!isRising && group === 0) || isCarried()) break;
        }
        waited = isRising && isHeld ? waited + dt : 0;
        if (waited > PATIENCE) advance(1);
        if (isSteered) walk(dt);
        if (!isTrunkThere || !isRising) {
          for (const each of steppers) {
            const { limb: { segments: chain, length }, foot, target, isSupport, group: own } = each;
            if (chain.every((i) => caught[i])) continue;
            const ground = each.swung < 1 ? null : surface.groundBelow(foot, length, length * 2);
            if (ground !== null) {
              const rest = ground + segments[chain.at(-1)!]!.thickness[1];
              // one that waits does not stay up in the air
              foot.y = Math.max(rest, own > group ? foot.y - speed * dt : foot.y);
            }
            each.isReleased ||= own <= group && isRising && !isSupport && mountOf(chain).distanceTo(foot) > length;
            if (each.isReleased) foot.copy(aim[chain.at(-1)!]!.end);
            // planted: it moves only when the movement moves its foot
            else if (!isSteered && own <= group && isRising && isSupport) foot.add(have.subVectors(target, foot).clampLength(0, speed * dt));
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
          caught[i] ||= isRising && (isRoot || isTrunkThere) && part.turn.angleTo(turn) < TURNED && part.place.distanceTo(place) < AT;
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
      for (const { foot, from, target, stepper } of steppers) for (const point of [foot, from, target, stepper.foothold, stepper.swingEnd]) point.sub(move);
    },
  };
}
