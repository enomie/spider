/**
 * Going on the hind legs alone, walking into running, the same for every animal: pace and strides from the length of its
 * legs (its motion may say its own, `AnimalMotion.twoLegs`), the flight of a run, and what arms, trunk and hands do
 * along with it. How it holds itself standing reared up is its posture.
 */
import { MathUtils } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { GaitDefinition } from '../../shared/creature-definition';
import { RADIANS } from '../math';
import type { GaitState } from './gait-state';
import { armsFreed } from './reared';
import type { Rig } from './rig';

/** defaults by the length of the hind legs, shares of it; the lift by the height of the hips */
const STRIDE = 0.7;
const RUN_STRIDE = 0.76;
const RUN_SWING = 0.64;
const RUN_LIFT = 0.42;
/** share of the walking pace of all fours, and running pace on a leg of one meter; with the square root of the leg */
const SPEED = 0.6;
const RUN_PACE = 3;
/** walking, share of each leg's cycle in the air, so one foot is always down */
const WALK_SWING = 0.38;
const MIN_CADENCE = 0.9;
/** how far ahead a foot comes down, share of the leg: running nearer under itself, pushing off further behind */
const LEAD = 0.4;
const RUN_LEAD = 0.28;
const GRAVITY = 9.81;
/** how far the hips go over the standing foot, share of the leg, and when in the stride they are furthest left */
const SWAY = 0.03;
const SWAY_AT = 0.3;
/** how far an upper arm swings to each side of where it hangs, walking and running, radians */
const ARM_SWING = 0.35;
const RUN_ARM_SWING = 0.8;
/** how much further the forearm comes forward than its upper arm on the way ahead: the elbow bends */
const ELBOW_SWING = 0.3;
/**
 * Leaping, the way of the upper arms through the flight: [phase, radians ahead of hanging]. Standing both go alike;
 * out of a stride the one across from the leading leg drives ahead and the other back, then both even out to balance.
 * Each starts where the arm is. Gathering itself they swing back. And how fast an arm can be swung, radians per second.
 */
const DRIVE = {
  both: [[0.45, 1.7], [1, 0.2]],
  across: [[0.35, 1.45], [1, 0.1]],
  same: [[0.4, -0.6], [1, 0.35]],
} as const;
const GATHER_BACK = 0.7;
const ARM_SPEED = 14;
/** share of the drop its stride calls for that stays as a leg passes under the hips; all of it with both ends out */
const PASSING = 0.4;
/**
 * Going aside, shares of the length of the leg: the way over a planted foot, shorter than ahead, and how far out of
 * the middle each foot then stands; and the share of the walking pace.
 */
const SIDE_STRIDE = 0.3;
const SIDE_STANCE = 0.24;
export const SIDE_PACE = 0.45;
/** running: how far the trunk leans ahead, how far bent the elbows are held, and each finger bone closed, radians */
const RUN_LEAN = 0.21;
const RUN_ELBOW = 1.45;
const FIST = 0.8;

export function createTwoLegs(animal: AnimalMotion, rig: Rig) {
  const leg = rig.feet[2]!.length;
  // a foot comes up behind no higher than the hips stand, however long a sprawled leg is
  const hipHeight = Math.min(leg, rig.height + rig.feet[2]!.mount.y);
  const stride = animal.twoLegs ?? {
    speed: animal.walk.speed * SPEED, run: RUN_PACE * Math.sqrt(leg),
    stride: STRIDE * leg, runStride: RUN_STRIDE * leg, runSwing: RUN_SWING, runLift: RUN_LIFT * hipHeight,
  };
  // what an elbow lacks to being held for running, one carried bent already needs less
  const { upperArm = 0, forearm = 0 } = animal.posture ?? {};
  const runBend = Math.max(0, RUN_ELBOW - (forearm - upperArm) * RADIANS);

  /** where each upper arm is now, positive back */
  const held = new Map<number, number>();
  /** and where it was as it left the ground */
  const left = new Map<number, number>();
  const along = (from: number, way: readonly (readonly [number, number])[], phase: number): number => {
    let [at, angle]: readonly [number, number] = [0, from];
    for (const [next, to] of way) {
      if (phase <= next) return MathUtils.lerp(angle, to, MathUtils.smoothstep(phase, at, next));
      [at, angle] = [next, to];
    }
    return angle;
  };

  return {
    speed: stride.speed,
    run: stride.run,
    /** how high a foot comes up behind, running */
    runLift: stride.runLift,
    /** 0 walking to 1 running, by its speed */
    running: (speed: number): number => MathUtils.smoothstep(speed, stride.speed, stride.run),
    /** how far ahead a foot comes down, share of the leg */
    lead: (running: number): number => MathUtils.lerp(LEAD, RUN_LEAD, running),
    /** the gait of long legs, long slow steps: less and less time on the ground, until it flies from foot to foot */
    gait: (running: number, ducked: number): Partial<GaitDefinition> => ({
      maxStride: MathUtils.lerp(stride.stride, stride.runStride, running) * ducked,
      minCadence: MIN_CADENCE,
      swingFraction: MathUtils.lerp(WALK_SWING, stride.runSwing, running),
      isOverlapping: running > 0.5,
    }),
    /** the way over a planted foot going `across` (0..1) of its way to the side, from `ahead` going straight */
    sideStride: (ahead: number, across: number): number => MathUtils.lerp(ahead, Math.min(ahead, SIDE_STRIDE * leg), across),
    /** how much further out each foot stands for that, share of how far out it stands */
    sideWidth: (across: number): number => across * Math.max(0, (SIDE_STANCE * leg) / Math.abs(rig.feet[2]!.rest.x) - 1),
    /**
     * How far down its hips are, stepping `stride` meters over a planted foot, at `phase` of its cycle: walking they are
     * lowest with both feet down and go over the standing leg; running that leg gives, lowest in the middle of its
     * `stance`, a share of the cycle.
     */
    sink(stride: number, phase: number, striding: number, running: number, stance: number): number {
      const reach = rig.feet[2]!.length;
      const half = Math.min(stride / 2, reach);
      const drop = reach - Math.sqrt(reach * reach - half * half);
      const lowest = (at: number): number => (1 + Math.cos(4 * Math.PI * (phase - at))) / 2;
      return drop * striding * (PASSING + (1 - PASSING) * MathUtils.lerp(lowest(0), lowest(stance / 2), running));
    },
    /** in flight its body goes up and comes down as anything thrown does */
    fly(state: GaitState, isFlying: boolean, flight: number, dt: number): void {
      state.flown = isFlying ? state.flown + dt : 0;
      state.hop = (GRAVITY / 2) * state.flown * Math.max(0, flight - state.flown);
    },
    /**
     * What a bone of the arm on `side` (1 left, -1 right) turns, positive back. On the ground with the beat of the
     * stride, against the leg of its side, which comes down ahead as the stride of the left one begins; gathering
     * itself (`coil`, 0..1) and leaping, by what the leap does. The arm gets there no faster than it can be swung.
     */
    armSwing(isUpper: boolean, side: number, state: GaitState, coil: number, dt: number): number {
      if (isUpper) {
        const beat = side * MathUtils.lerp(ARM_SWING, RUN_ARM_SWING, state.running) * Math.cos(2 * Math.PI * state.stride) * state.striding;
        let wanted = beat + GATHER_BACK * coil;
        if (state.leap) {
          const { lead, phase } = state.leap;
          if (!left.has(side)) left.set(side, held.get(side) ?? wanted);
          const way = lead === 0 ? DRIVE.both : lead === side ? DRIVE.same : DRIVE.across;
          wanted = -along(-left.get(side)!, way, phase);
        } else left.delete(side);
        const now = held.get(side) ?? wanted;
        held.set(side, now + MathUtils.clamp(wanted - now, -ARM_SPEED * dt, ARM_SPEED * dt));
        return held.get(side)!;
      }
      // the elbow bends as the arm comes forward, and is held bent running
      return ELBOW_SWING * Math.min(0, held.get(side) ?? 0) - runBend * state.running;
    },
    /** how far to the left its weight is, over the foot it stands on; running it hardly goes there */
    sway: (state: GaitState): number =>
      SWAY * leg * Math.cos(2 * Math.PI * (state.stride - SWAY_AT)) * state.striding * (1 - state.running) * armsFreed(state.upright),
    /** how far trunk and head lean ahead: the trunk does, the head still looks level */
    lean: (isRoot: boolean, isHead: boolean, running: number): number => RUN_LEAN * running * (isRoot ? 1 : isHead ? -1 : 0),
    fist: (running: number): number => FIST * running,
  };
}

export type TwoLegs = ReturnType<typeof createTwoLegs>;
