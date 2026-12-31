/**
 * The free source of the arms: the shape they have off the ground. Hanging as the posture has it, swinging against the
 * legs, leaping, and what a gait style adds. `arm-pose.ts` takes the hand targets from it.
 */
import { MathUtils, Quaternion } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import { RADIANS } from '../math';
import type { GaitState } from './gait-state';
import { isOnTwoLegs, trunkTurned } from './reared';
import type { Rig } from './rig';
import type { createStandPosture } from './stand-posture';
import { styleWave } from './style-pose';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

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
/** running: how far bent the elbows are held, and each finger bone closed, radians */
const RUN_ELBOW = 1.45;
const FIST = 0.8;

export function createFreeArms(animal: AnimalMotion, segments: readonly Segment[], { chains, feet }: Rig, posture: ReturnType<typeof createStandPosture>) {
  const arms = chains.filter((_, i) => feet[i]!.isFront);
  /** the arm and all that hangs on it */
  const roots = new Set(arms.flatMap(({ blade, upper }) => [blade, upper]));
  const inArm: boolean[] = [];
  segments.forEach(({ parent }, i) => (inArm[i] = roots.has(i) || (parent >= 0 && inArm[parent]!)));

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

  /**
   * What a bone of the arm on `side` (1 left, -1 right) turns, positive back. On the ground with the beat of the
   * stride, against the leg of its side, which comes down ahead as the stride of the left one begins; gathering
   * itself (`coil`, 0..1) and leaping, by what the leap does. The arm gets there no faster than it can be swung.
   */
  const armSwing = (isUpper: boolean, side: number, state: GaitState, coil: number, dt: number): number => {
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
  };

  /**
   * The arms of `posed` in their free shape, facing `facing`, `dt` seconds on; none while the forepaws are on the ground.
   * To be asked once a pose: the swing goes on either way.
   */
  const shape = (posed: readonly SegmentPose[], state: GaitState, coil: number, facing: Quaternion, dt: number): SegmentPose[] => {
    const swung = new Map<number, number>();
    const spread = new Map<number, number>();
    chains.forEach(({ upper, lower }, chain) => {
      if (!feet[chain]!.isFront) return;
      // the right arm half a stride on from the left
      for (const [bone, isUpper] of [[upper, true], [lower, false]] as const) {
        const own = isUpper ? styleWave(state, 'armSwing', chain * 0.5) : -styleWave(state, 'elbow', chain * 0.5);
        swung.set(bone, armSwing(isUpper, feet[chain]!.side, state, coil, dt) + own);
      }
      // out from the body, each arm to its side
      spread.set(upper, (chain === 0 ? 1 : -1) * styleWave(state, 'armAway', chain * 0.5));
    });
    if (!isOnTwoLegs(state.upright)) return [];
    // arms hang down, not along the trunk: what that still has to rear up, the upper arms take off
    const lacking = animal.rearsTo * RADIANS * (1 - trunkTurned(state.upright));
    for (const { upper } of arms) swung.set(upper, swung.get(upper)! - lacking);
    const free = [...posed];
    posture.apply(free, 1, facing, (i) => inArm[i]!, (i) => swung.get(i) ?? 0, false, FIST * state.running, (i) => spread.get(i) ?? 0);
    return free;
  };
  return { shape, isInArm: (i: number): boolean => inArm[i]! };
}
