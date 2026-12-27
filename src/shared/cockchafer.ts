/** Cockchafer: a stout brown beetle with wing cases, one pair of folding wings and fan antennae. */
import { segment } from './centipedes';
import { LIVING_SCALE, scaleCreature } from './creature-scale';
import type { AppendageDefinition, CreatureDefinition, LegPairDefinition } from './creature-definition';

const BROWN = 0x6e3514;
const BLACK = 0x17100b;
const PALE = 0xe6dcc4;

const leg = (i: 0 | 1 | 2): LegPairDefinition => {
  const length = [0.7, 0.78, 0.9][i]!;
  const phase = i === 1 ? 0.5 : 0;
  return {
    bodyNode: 1,
    mount: [0.17, -0.12, [0.1, -0.06, -0.18][i]!],
    heading: [40, 95, 140][i]!,
    reach: length * 0.62,
    phase: [phase, 0.5 - phase],
    hasClaws: true,
    segments: [
      segment(length * 0.14, 0.05, 'yaw', 0, 40),
      segment(length * 0.33, 0.045, 'pitch', 36, 45),
      segment(length * 0.31, 0.034, 'pitch', -78, 60),
      segment(length * 0.22, 0.022, 'pitch', -28, 50),
    ],
  };
};

/** a fan of three lamellae on each side */
const antennae: AppendageDefinition[] = [18, 40, 62].map((heading) => ({
  tip: 'antenna',
  bodyNode: 0,
  mount: [0.08, 0.05, 0.09],
  heading,
  isMirrored: true,
  sway: 8,
  twitch: 6,
  segments: [segment(0.13, 0.03, 'pitch', 30), segment(0.1, 0.022, 'pitch', -25), segment(0.11, 0.016, 'pitch', -10)],
  tipThickness: 0.007,
}));

export const COCKCHAFER: CreatureDefinition = scaleCreature({
  id: 'cockchafer',
  stanceHeight: 0.3,
  body: [
    { size: [0.28, 0.22, 0.24], spacing: 0, shape: 'head', skin: 'lacquer', color: BLACK },
    { size: [0.52, 0.34, 0.38], spacing: 0.27, skin: 'lacquer', color: BLACK },
    { size: [0.62, 0.42, 0.82], spacing: 0.55, skin: 'lacquer', color: BLACK, marking: 'flanks' },
    { size: [0.16, 0.11, 0.34], spacing: 0.46, skin: 'lacquer', color: BROWN },
  ],
  legs: [leg(0), leg(1), leg(2)],
  appendages: antennae,
  eyes: [
    { at: [0.8, 0.15], radius: 0.05 },
    { at: [-0.8, 0.15], radius: 0.05 },
  ],
  wingCases: [{ bodyNode: 2, mount: [0.005, 0.1, 0.42], size: [0.34, 0.17, 0.88], open: { yaw: 35, pitch: 30, roll: 45 }, color: BROWN }],
  wings: [
    {
      bodyNode: 2,
      mount: [0.1, 0.17, 0.3],
      segments: [{ length: 0.42, thickness: 0.014 }, { length: 0.34, thickness: 0.011 }, { length: 0.46, thickness: 0.007 }],
      outline: [[2, 0.9, 0.12], [2, 0.3, 0.26], [1, 0.5, 0.32], [0, 0.7, 0.26], [0, 0.15, 0.1]],
      veins: [[0, 7, 6], [1, 6, 5], [2, 5, 4], [0, 8]],
      poses: {
        folded: { sweep: 91, raise: -1, twist: 0, bends: [4, 172] },
        spread: { sweep: 8, raise: 16, twist: 0, bends: [0, 0] },
        up: { sweep: -2, raise: 52, twist: -22 },
        down: { sweep: 14, raise: -34, twist: 28 },
      },
      color: 0xb98a4e,
    },
  ],
  wingbeat: { rate: 24, pumpTime: 1, caseTime: 0.3, unfoldTime: 0.6, spinUpTime: 0.5 },
  flying: { speed: 3.5, sprintSpeed: 5.5, acceleration: 8, turnRate: 110, landingImpact: 0.9 },
  colors: { body: BROWN, legs: 0x7a3c16, marking: PALE },
  gait: { swingFraction: 0.42, maxStride: 0.3, stepHeight: 0.1, sprintStride: 0.42, sprintStepHeight: 0.13, minCadence: 3 },
  movement: { speed: 2.8, sprintSpeed: 4.8, acceleration: 25, turnRate: 320, jumpSpeed: 5, sprintJumpSpeed: 7, chargeTime: 0.6 },
}, LIVING_SCALE);
