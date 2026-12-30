/**
 * What a gait style adds to a walk (docs/GAIT_STYLE.md), for every animal and both stances: waves of the stride on hips,
 * chest and arms. The steps a style sets are taken by the walk and the footwork.
 */
import { MathUtils } from 'three';
import { GAIT_HARMONICS, type GaitChannelName } from '../../shared/skeleton/gait-style';
import { RADIANS } from '../math';
import type { GaitState } from './gait-state';

/** how much of its waves side to side and up and down a run leaves */
const RUNNING_LEAVES = 0.3;

/**
 * A channel of the style now, `on` strides ahead: its posture always, its wave as far as it walks. Meters stay, degrees
 * come as radians.
 */
export function styleWave(state: GaitState, name: GaitChannelName, on = 0): number {
  const { offset, amplitude, shift } = state.style.channels[name];
  const wave = Math.cos(2 * Math.PI * GAIT_HARMONICS[name] * (state.stride + on - shift));
  const value = offset + amplitude * wave * state.striding;
  return name === 'weightShift' || name === 'hipDip' ? value : value * RADIANS;
}

/** the side to side and up and down of a style, which running mostly takes away */
export const styleSway = (state: GaitState, name: GaitChannelName): number =>
  styleWave(state, name) * MathUtils.lerp(1, RUNNING_LEAVES, state.running);
