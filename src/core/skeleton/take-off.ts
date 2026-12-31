/**
 * The take-off of every body that leaps on legs, two or four, out of its stride at its moment: the hind legs set down
 * under the body and stay, what stands on forelegs comes up off them, and the braced hind legs push. On two legs they
 * are the hind legs. Where that moment does not come, the planted limbs push as they are.
 *
 * Reared up and going, it takes off in its rhythm: off the one hind leg that is just passing under the hips, the other
 * swinging ahead of it. Reared up and standing, off both.
 */
import { Vector3 } from 'three';
import { findPushLimbs, pushShare, LONE_PUSH, TRAIL } from '../push-off';
import type { Surface } from '../surface';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';

/** longest it waits for its moment, seconds, and how high over the ground a forepaw is drawn up, in legs */
const GATHER_MOST = 0.8;
const TUCK = 0.35;
/** hind paws no further behind their hips than this share of a leg need no step to gather */
const GATHERED = 0.25;
/** reared up and going: the leg it leaps off is from a little ahead of its place to this far behind, in legs */
const UNDER = 0.05;
const BEHIND = 0.45;
/** faster than this many legs a second it is going, not standing */
const GOING = 0.6;
/** off the ground by this share of its leg a forepaw is up */
const CLEAR_OF_GROUND = 0.08;
/** how high a hind paw gathering under the body lifts, in legs, and how close to its spot it is set down, in legs */
const GATHER_RISE = 0.2;
const SET = 0.08;

/** what a body keeps of its take-off, for its walking and its pose to go by */
interface TakeOffState {
  /** the paws that stay where the take-off has them */
  hold: 'hind' | 'all' | null;
  /** how far the forequarters are up, 0..1 */
  rear: number;
}

interface TakeOffTick {
  front: Girdle;
  rear: Girdle;
  speed: number;
  /** seconds of the gathering step, and of coming up off the forelegs */
  reachTime: number;
  /** it can gather itself where it is; else the planted limbs push */
  isLevel: boolean;
  /** on its hind legs alone */
  isUpright: boolean;
  /** where a swinging paw is shown, where its swing is not drawn at its point */
  shown?: ((i: number) => Vector3 | null) | undefined;
}

export interface Push {
  /** the limbs that push */
  limbs: readonly number[];
  /** reared up: the hind leg that goes ahead through the flight, and lands first; null for both alike */
  lead: number | null;
  /** share of the full push they give */
  strength: number;
}

export function createTakeOff({ footwork, surface, height, state }: {
  footwork: ReturnType<typeof createFootwork>;
  surface: Surface;
  /** of the body over the ground, standing */
  height: number;
  state: TakeOffState;
}) {
  const hasForelimbs = footwork.feet.some((foot) => foot.definition.isFront);
  const hind = footwork.feet.flatMap((foot, i) => (foot.definition.isFront ? [] : [i]));
  const side = new Vector3();
  const goal = new Vector3();
  const carried = new Vector3();
  const still = new Vector3();
  const way = new Vector3();
  let pending: { waited: number; isRearing: boolean; spots: Vector3[] | null } | null = null;

  const stop = (): void => {
    pending = null;
    state.hold = null;
  };

  /** one quick step of both together, to where they will be under the hips */
  const gather = (dt: number, { rear, speed, reachTime, shown }: TakeOffTick): void => {
    const gathering = pending!;
    const isFirst = !gathering.spots;
    gathering.spots ??= hind.map((i) => {
      const { rest } = footwork.feet[i]!.definition;
      const spot = rear.point.clone().addScaledVector(side.crossVectors(rear.up, rear.forward), rest.x)
        .addScaledVector(rear.forward, rest.z + speed * reachTime);
      const ground = surface.groundBelow(spot, height / 2, height * 2);
      return spot.setY((ground ?? spot.y - height) + rest.height);
    });
    hind.forEach((i, k) => {
      // the one already there waits for the other
      if (!isFirst && !footwork.feet[i]!.isSwinging) return;
      const at = isFirst ? shown?.(i) : null;
      if (at) footwork.takeOver(i, at);
      // lifted over its way, down onto the spot
      const spot = gathering.spots![k]!;
      const { point, definition } = footwork.feet[i]!;
      goal.copy(spot).y += Math.min(Math.hypot(spot.x - point.x, spot.z - point.z), definition.length * GATHER_RISE);
      footwork.float(dt, i, goal, still, reachTime - gathering.waited, spot.y);
      if (point.distanceTo(spot) <= definition.length * SET) footwork.set(i, spot);
    });
  };

  return {
    /** let go, and not off the ground yet */
    get isGathering(): boolean {
      return !!pending;
    },
    start(): void {
      pending = { waited: 0, isRearing: false, spots: null };
    },
    stop,
    /** one tick of it; the push once it is time, which ends it */
    step(dt: number, tick: TakeOffTick): Push | null {
      if (!pending) return null;
      const { front, rear, speed, reachTime, isLevel: canGather } = tick;
      const limbs = footwork.feet.map(({ point, isSwinging, definition }) => {
        const girdle = definition.isFront ? front : rear;
        return { isFront: definition.isFront, isSwinging, ahead: way.subVectors(point, girdle.point).dot(girdle.forward) - definition.rest.z };
      });
      const length = footwork.feet.reduce((sum, foot) => sum + foot.definition.length, 0) / footwork.feet.length;
      pending.waited += dt;
      if (tick.isUpright) {
        const planted = hind.filter((i) => !limbs[i]!.isSwinging);
        const isLate = pending.waited >= GATHER_MOST;
        if (speed > GOING * length) {
          const under = planted.find((i) => limbs[i]!.ahead <= UNDER * length && limbs[i]!.ahead > -BEHIND * length);
          const from = under ?? (isLate ? planted[0] : undefined);
          if (from === undefined) return null;
          stop();
          return { limbs: [from], lead: hind.find((i) => i !== from)!, strength: 1 };
        }
        // it goes down on both before it leaps
        if (pending.waited < reachTime || (planted.length < hind.length && !isLate) || planted.length === 0) return null;
        stop();
        return { limbs: planted, lead: null, strength: 1 };
      }
      const isLevel = canGather && pending.waited < GATHER_MOST;
      let pushing = findPushLimbs(limbs, TRAIL * length);
      if (!isLevel) state.hold = null;
      if (isLevel) {
        state.hold = 'hind';
        const isBraced = hind.every((i) => !limbs[i]!.isSwinging);
        if (!pending.isRearing) {
          const isUnder = hind.every((i) => limbs[i]!.ahead > -GATHERED * length);
          // having gathered once, it goes as soon as both are down
          if (!(isBraced && (isUnder || pending.spots))) {
            gather(dt, tick);
            return null;
          }
        }
        pending.isRearing = true;
        state.hold = 'all';
        state.rear = Math.min(1, state.rear + dt / reachTime);
        const gaps = footwork.gaps();
        footwork.feet.forEach((foot, i) => {
          const { isFront, rest, length: leg, mount } = foot.definition;
          if (!isFront) return;
          // drawn up under the shoulder
          goal.copy(front.point).addScaledVector(side.crossVectors(front.up, front.forward), rest.x)
            .addScaledVector(front.forward, mount.z);
          goal.y = (surface.groundBelow(goal, height / 2, height * 2) ?? goal.y - height) + rest.height + leg * TUCK;
          footwork.float(dt, i, goal, carried.copy(front.forward).multiplyScalar(speed), reachTime * (1 - state.rear), null);
        });
        const isUp = footwork.feet.every(({ definition }, i) => !definition.isFront || gaps[i]! > definition.length * CLEAR_OF_GROUND);
        // it pushes as it is up, or before the hind legs are left behind; on two legs there is nothing to come up off
        const isSpent = hind.some((i) => limbs[i]!.ahead < -TRAIL * length);
        if (!(isUp && (!hasForelimbs || state.rear >= 1 || isSpent))) return null;
        pushing = hind;
      }
      if (pushing.length === 0) return null;
      stop();
      // braced, the hind legs give all they have
      return { limbs: pushing, lead: null, strength: isLevel ? 1 : pushShare(pushing.length, limbs.length, LONE_PUSH) };
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      for (const spot of pending?.spots ?? []) {
        spot.x -= x;
        spot.z -= z;
      }
    },
  };
}
