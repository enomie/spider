/** The stride phase, held to the feet, and what each gait channel is at a phase (docs/GAIT_STYLE.md). */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { GAIT_HARMONICS, type GaitChannelName, type GaitStyle } from '../../shared/skeleton/gait-style';
import { RADIANS, WORLD_UP } from '../math';

/** how fast the phase is brought to the feet, per second */
const LOCK = 6;
const FORWARD = new Vector3(0, 0, 1);
const rolled = new Quaternion();

/**
 * Counts strides, left and right step, with the cadence. Where a foot touches down earlier or later than its turn, the
 * phase goes over to it: the left at 0, the right at half a stride.
 */
export function createStridePhase() {
  let phase = 0;
  let error = 0;
  const wasSwinging = [false, false];
  return (dt: number, advance: number, isSwinging: readonly boolean[]): number => {
    phase += advance;
    isSwinging.forEach((swinging, i) => {
      if (wasSwinging[i] && !swinging) error = MathUtils.euclideanModulo(i / 2 - phase + 0.5, 1) - 0.5;
      wasSwinging[i] = swinging;
    });
    // it may wait for a foot, but never runs backwards: the arms would swing back
    const correction = Math.max(-advance, error * Math.min(1, LOCK * dt));
    error -= correction;
    phase += correction;
    return phase;
  };
}

/** one channel at a stride phase, as strong as `amount` says, 0 none */
export function sampleChannel(style: GaitStyle, name: GaitChannelName, phase: number, amount: number): number {
  const { offset, amplitude, shift } = style.channels[name];
  return amount * (offset + amplitude * Math.cos(2 * Math.PI * GAIT_HARMONICS[name] * (phase - shift)));
}

/** how the pelvis is turned and rolled: facing `heading`, turn and roll in degrees */
export function orientPelvis(heading: number, turn: number, roll: number, out: Quaternion): Quaternion {
  // turning about up takes the left side back
  return out.setFromAxisAngle(WORLD_UP, heading - turn * RADIANS).multiply(rolled.setFromAxisAngle(FORWARD, roll * RADIANS));
}
