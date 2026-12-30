/**
 * The walk of an upright walker as a few waves of the stride phase (docs/GAIT_STYLE.md). Phase 0 is the left foot
 * touching down. Degrees and meters, on top of how it stands. All estimates, to be tuned by eye.
 */

export interface GaitChannel {
  offset: number;
  /** of the wave around the offset */
  amplitude: number;
  /** stride phase at which the wave is at its highest, 0..1 */
  shift: number;
}

export type GaitChannelName =
  | 'pelvisTurn' | 'pelvisRoll' | 'weightShift' | 'hipDip' | 'chestTurn' | 'chestRoll' | 'lean' | 'armSwing' | 'armAway' | 'elbow';

export type GaitStyle = Readonly<Record<GaitChannelName, GaitChannel>>;

/** waves per stride: once a stride, or once a step */
export const GAIT_HARMONICS: Readonly<Record<GaitChannelName, 1 | 2>> = {
  pelvisTurn: 1, pelvisRoll: 1, weightShift: 1, hipDip: 2, chestTurn: 1, chestRoll: 1, lean: 2, armSwing: 1, armAway: 1, elbow: 1,
};

/**
 * Signs: turn and roll positive with the left side ahead and up; weight shift to the left; hip dip downwards; lean
 * forward; arm swing backwards, arm away out from the body and elbow bent, each of the left arm, the right half a stride on.
 */
export const NEUTRAL_GAIT_STYLE: GaitStyle = {
  pelvisTurn: { offset: 0, amplitude: 7, shift: 0 },
  pelvisRoll: { offset: 0, amplitude: 5, shift: 0.1 },
  weightShift: { offset: 0, amplitude: 0.03, shift: 0.3 },
  hipDip: { offset: 0.01, amplitude: 0.01, shift: 0.05 },
  chestTurn: { offset: 0, amplitude: 6, shift: 0.5 },
  chestRoll: { offset: 0, amplitude: 3, shift: 0.6 },
  lean: { offset: 2, amplitude: 1, shift: 0.1 },
  armSwing: { offset: 0, amplitude: 26, shift: 0.02 },
  armAway: { offset: 2, amplitude: 1, shift: 0.5 },
  elbow: { offset: 12, amplitude: 12, shift: 0.58 },
};
