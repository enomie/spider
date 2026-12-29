/** The back of a walking animal, as joint angles over the gait cycle. */
import { computeIdleWave } from '../idle-wave';
import type { AnimalMotion, BackSettings } from '../../shared/skeleton/animal-motion';
import { legPhase } from '../gait';
import type { JointAngles } from './skeleton';

const TURN = Math.PI * 2;
const HIND_RIGHT = legPhase(1, true, 2);
const FRONT_RIGHT = legPhase(0, true, 2);

export interface BackMotion {
  /** of the root, which has no joint: meters up, degrees about its own axis and sideways */
  rise: number;
  roll: number;
  yaw: number;
  /** trunk and tail, by segment name */
  angles: Record<string, NonNullable<JointAngles[string]>>;
}

/**
 * `cycle` is the gait cycle, `amount` 0 (still) to 1 (walking) and beyond to exaggerate.
 */
export function computeBackMotion({ back, walk }: AnimalMotion, tailCount: number, cycle: number, amount: number): BackMotion {
  const { hips, shoulders, arch, tail } = back;
  const { gait } = walk;
  /** 1 when the leg of that phase is in the middle of its swing, -1 half a cycle later */
  const swinging = (phase: number) => Math.cos(TURN * (cycle - phase - gait.swingFraction / 2));
  const hind = swinging(HIND_RIGHT);
  const front = swinging(FRONT_RIGHT);
  // twice per cycle: once over each leg that carries alone
  const hindRise = Math.cos(2 * TURN * (cycle - HIND_RIGHT - gait.swingFraction / 2));
  const frontRise = Math.cos(2 * TURN * (cycle - FRONT_RIGHT - gait.swingFraction / 2));

  const rise = hips.rise * hindRise * amount;
  // twist positive rolls the right side down; side positive turns the front end to the right
  const roll = hips.roll * hind * amount;
  const yaw = -hips.turn * hind * amount;
  const bend = -shoulders.bend * frontRise * amount;
  const angles: BackMotion['angles'] = {
    lowerBack: { bend: bend + arch * hindRise * amount, twist: -roll, side: -yaw },
    chest: {
      bend: bend - (arch * hindRise * amount) / 2,
      twist: shoulders.roll * front * amount,
      side: -shoulders.turn * front * amount,
    },
  };
  for (let i = 1; i <= tailCount; i++) {
    angles[`tail${i}`] = { side: tail.sway * amount * Math.sin(TURN * cycle - i * tail.lag) };
  }
  return { rise, roll, yaw, angles };
}

/**
 * Trot and gallop move the body as one: it bounces off the ground, and in the gallop the back rounds and stretches.
 * `gait` is 0 walk, 1 trot, 2 gallop.
 */
export function computeRunMotion({ run }: AnimalMotion, cycle: number, gait: number) {
  const { bounce, flex } = run;
  const trot = Math.max(0, 1 - Math.abs(gait - 1));
  const gallop = Math.max(0, gait - 1);
  /** 1 gathered, -1 stretched */
  const gathered = Math.cos(TURN * (cycle - bounce.gallopAt)) * gallop;
  const rise =
    bounce.trot * trot * Math.cos(2 * TURN * (cycle - bounce.trotAt)) +
    bounce.gallop * gallop * Math.cos(TURN * (cycle - bounce.gallopAt));
  return {
    rise,
    /** of the hips, degrees, positive noses down */
    pitch: -flex.pelvis * gathered,
    angles: { lowerBack: { bend: flex.lowerBack * gathered }, chest: { bend: flex.chest * gathered } },
  };
}

/** the tail against whatever throws the body about: degrees per segment, to its own left and upward */
export function computeTail(tailCount: number, swing: number, lift: number) {
  const angles: Record<string, { side: number; bend: number }> = {};
  for (let i = 1; i <= tailCount; i++) angles[`tail${i}`] = { side: swing, bend: lift };
  return angles;
}

/**
 * The spine in a turn: hips swung out, everything ahead and behind curving toward the inside, the head leading.
 * `turning` is in degrees per second, positive to the left.
 */
export function computeCurve({ curve }: BackSettings, tailCount: number, turning: number) {
  const { back, neck, skull, tail } = curve;
  const bend = turning * back;
  // side and yaw are positive to the right
  const angles: Record<string, { side: number }> = {
    lowerBack: { side: -bend },
    chest: { side: -bend },
    neck: { side: -bend * neck },
    skull: { side: -bend * skull },
  };
  for (let i = 1; i <= tailCount; i++) angles[`tail${i}`] = { side: -bend * tail };
  return { yaw: bend, bend, angles };
}

/** a fixed scatter 0..1 for each whole number: irregular, yet the same every run */
export const scatter = (n: number) => Math.abs(Math.sin(n * 91.7) * 43758.5) % 1;

/** how far each tail segment lags behind the one before while standing, turns */
const IDLE_TAIL_LAG = 0.45 / TURN;

/** the tail of a standing animal `time` seconds on: a slow wave, and now and then a flick of the tip */
export function computeIdleTail({ idle }: BackSettings, tailCount: number, time: number, amount: number) {
  const { sway, period, twitch, every, lasts, flicks } = idle;
  const slot = Math.floor(time / every);
  const since = time - slot * every - scatter(slot) * (every - lasts);
  const flick = since > 0 && since < lasts ? Math.sin((Math.PI * since) / lasts) * Math.sin(TURN * flicks * since) : 0;
  const angles: Record<string, { side: number }> = {};
  for (let i = 1; i <= tailCount; i++) {
    const tipward = Math.max(0, i - tailCount + 3) / 3;
    angles[`tail${i}`] = { side: amount * (sway * computeIdleWave(time, period, i * IDLE_TAIL_LAG) + twitch * flick * tipward) };
  }
  return angles;
}
