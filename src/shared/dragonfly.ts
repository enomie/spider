/** Dragonfly: large eyes, a long slender abdomen, two pairs of wings that beat on their own and lie back at rest. */
import { createInsectLeg } from './leg-patterns';
import { LIVING_SCALE, scaleCreature } from './creature-scale';
import type { CreatureDefinition, LegPairDefinition, WingDefinition } from './creature-definition';

const GREEN = 0x4f7a2a;
const BLUE = 0x1f6fa8;
const DARK = 0x16150f;
const WING_COLOR = 0xc4d2d6;

/** folded: flat back over the abdomen, each pair at its own height */
const wing = (
  mount: WingDefinition['mount'],
  [inner, outer]: readonly [number, number],
  chord: number,
  sweep: number,
  phase: number,
  foldedRaise: number,
): WingDefinition => {
  const spread = { sweep, raise: 8, twist: 0 };
  return {
    bodyNode: 1,
    mount,
    segments: [{ length: inner, thickness: 0.012 }, { length: outer, thickness: 0.007 }],
    outline: [[1, 0.93, chord * 0.55], [1, 0.45, chord * 0.95], [0, 0.95, chord], [0, 0.45, chord * 0.9], [0, 0.1, chord * 0.4]],
    veins: [[0, 7, 6], [1, 5, 4], [1, 4], [0, 6]],
    poses: {
      folded: { sweep: 92, raise: foldedRaise, twist: 0 },
      spread,
      up: { sweep: sweep - 4, raise: 40, twist: -28 },
      down: { sweep: sweep + 4, raise: -26, twist: 28 },
    },
    phase,
    color: WING_COLOR,
  };
};

/** short legs, set close behind the head and reaching forward, to hold on rather than to walk */
const leg = (i: 0 | 1 | 2): LegPairDefinition => {
  const length = [0.46, 0.6, 0.72][i]!;
  return createInsectLeg([0.09, -0.11, [0.14, 0.04, -0.06][i]!], [30, 75, 120][i]!, length, 0.6, [
    { share: 0.14, thickness: 0.03, rest: 0, range: 40 },
    { share: 0.34, thickness: 0.025, rest: 35, range: 50 },
    { share: 0.32, thickness: 0.018, rest: -80, range: 60 },
    { share: 0.2, thickness: 0.012, rest: -25, range: 50 },
  ]);
};

/** one ring of the abdomen */
const ring = (width: number, length: number, spacing: number, color: number) =>
  ({ size: [width, width, length] as const, spacing, color, skin: 'lacquer' as const, marking: 'bands' as const });

export const DRAGONFLY: CreatureDefinition = scaleCreature({
  id: 'dragonfly',
  stanceHeight: 0.26,
  body: [
    { size: [0.36, 0.24, 0.22], spacing: 0, shape: 'head', skin: 'lacquer', color: GREEN },
    { size: [0.3, 0.3, 0.42], spacing: 0.29, shape: 'thorax', skin: 'chitin', color: GREEN },
    ring(0.15, 0.36, 0.37, BLUE),
    ring(0.12, 0.36, 0.33, BLUE),
    ring(0.11, 0.36, 0.33, BLUE),
    ring(0.13, 0.26, 0.29, DARK),
  ],
  legs: [leg(0), leg(1), leg(2)],
  wings: [
    wing([0.1, 0.15, 0.07], [0.66, 0.58], 0.23, -2, 0, 9),
    wing([0.1, 0.14, -0.11], [0.62, 0.54], 0.3, 14, 0.5, 6),
  ],
  wingbeat: { rate: 30, unfoldTime: 0.2, spinUpTime: 0.15 },
  flying: { speed: 8, sprintSpeed: 14, acceleration: 55, turnRate: 540, holdsHeading: true, canGlide: true },
  eyes: [
    { at: [0.62, 0.3], radius: 0.11, stretch: [0.9, 1, 1] },
    { at: [-0.62, 0.3], radius: 0.11, stretch: [0.9, 1, 1] },
  ],
  eyeGlass: 0x2f8f7a,
  colors: { body: GREEN, legs: DARK, marking: DARK },
  gait: { swingFraction: 0.4, maxStride: 0.22, stepHeight: 0.07, sprintStride: 0.3, sprintStepHeight: 0.09, minCadence: 3 },
  movement: { speed: 2.6, sprintSpeed: 4.5, acceleration: 30, turnRate: 360, jumpSpeed: 5, sprintJumpSpeed: 7, chargeTime: 0.3 },
}, LIVING_SCALE);
