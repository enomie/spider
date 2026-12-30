/**
 * The style of a walk as a few waves of the stride phase (docs/GAIT_STYLE.md), for every animal. Phase 0 is the left hind
 * foot touching down. Degrees and meters, on top of how it walks, so the neutral style adds nothing. All estimates, to be
 * tuned by eye.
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

/** how a style sets its steps, on top of the walk */
export interface GaitSteps {
  /** each foot further out to its side, share of how far out it stands: alike for a narrow and a sprawled stance */
  width: number;
  /** toes turned outward, degrees */
  toeOut: number;
  /** share longer the longest stride and faster the walk */
  length: number;
  speed: number;
  /** higher the swinging foot, meters */
  height: number;
}

export interface GaitStyle {
  readonly channels: Readonly<Record<GaitChannelName, GaitChannel>>;
  readonly steps: Readonly<GaitSteps>;
}

/** what a style adds to the neutral walk; what it leaves out stays */
export interface GaitDifference {
  readonly channels: Readonly<Partial<Record<GaitChannelName, Partial<GaitChannel>>>>;
  readonly steps: Readonly<Partial<GaitSteps>>;
}

/** waves per stride: once a stride, or once a step */
export const GAIT_HARMONICS: Readonly<Record<GaitChannelName, 1 | 2>> = {
  pelvisTurn: 1, pelvisRoll: 1, weightShift: 1, hipDip: 2, chestTurn: 1, chestRoll: 1, lean: 2, armSwing: 1, armAway: 1, elbow: 1,
};

/**
 * Signs: turn and roll positive with the left side ahead and up; weight shift to the left; hip dip downwards; lean
 * forward; arm swing backwards, arm away out from the body and elbow bent, each of the left arm, the right half a stride on.
 */
export const NEUTRAL_GAIT_STYLE: GaitStyle = {
  channels: {
    pelvisTurn: { offset: 0, amplitude: 0, shift: 0 },
    pelvisRoll: { offset: 0, amplitude: 0, shift: 0.1 },
    weightShift: { offset: 0, amplitude: 0, shift: 0.3 },
    hipDip: { offset: 0, amplitude: 0, shift: 0.05 },
    chestTurn: { offset: 0, amplitude: 0, shift: 0.5 },
    chestRoll: { offset: 0, amplitude: 0, shift: 0.6 },
    lean: { offset: 0, amplitude: 0, shift: 0.1 },
    armSwing: { offset: 0, amplitude: 0, shift: 0.02 },
    armAway: { offset: 0, amplitude: 0, shift: 0.5 },
    elbow: { offset: 0, amplitude: 0, shift: 0.58 },
  },
  steps: { width: 0, toeOut: 0, length: 0, speed: 0, height: 0 },
};

/** the styles, each as its difference to the neutral walk at weight 1 */
export const GAIT_DIFFERENCES = {
  /** a man taking his room: shoulders rolling, weight from side to side, elbows out, feet apart */
  swagger: {
    channels: {
      pelvisRoll: { amplitude: -1 },
      weightShift: { amplitude: 0.02 },
      chestTurn: { amplitude: 4 },
      chestRoll: { amplitude: 5 },
      lean: { offset: -2 },
      armSwing: { amplitude: 3 },
      armAway: { offset: 9 },
    },
    steps: { width: 0.45, toeOut: 9, speed: -0.05 },
  },
  /** on the way somewhere: quicker and longer steps, leaning into them, the arms going */
  motivated: {
    channels: {
      pelvisTurn: { amplitude: 2 },
      hipDip: { amplitude: 0.006 },
      lean: { offset: 3 },
      armSwing: { amplitude: 10 },
      elbow: { offset: 8 },
    },
    steps: { length: 0.1, speed: 0.25, height: 0.02 },
  },
} as const satisfies Record<string, GaitDifference>;

export type GaitStyleName = keyof typeof GAIT_DIFFERENCES;

/** the walk with each difference added by its weight: 0 none, 1 as meant, more caricatures it */
export function mixGaitStyle(base: GaitStyle, weighted: readonly (readonly [GaitDifference, number])[]): GaitStyle {
  const channels = { ...base.channels };
  const steps = { ...base.steps };
  for (const [difference, weight] of weighted) {
    for (const [name, added] of Object.entries(difference.channels) as [GaitChannelName, Partial<GaitChannel>][]) {
      const { offset, amplitude, shift } = channels[name];
      channels[name] = {
        offset: offset + weight * (added.offset ?? 0),
        amplitude: Math.max(0, amplitude + weight * (added.amplitude ?? 0)),
        shift: shift + weight * (added.shift ?? 0),
      };
    }
    for (const [key, added] of Object.entries(difference.steps) as [keyof GaitSteps, number][]) steps[key] += weight * added;
  }
  return { channels, steps };
}
