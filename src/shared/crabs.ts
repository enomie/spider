import { segment } from './centipedes';
import type { AppendageDefinition, CreatureDefinition, LegPairDefinition } from './creature-definition';

const legSegments = [
  segment(0.1, 0.05, 'yaw', 0, 40),
  segment(0.36, 0.045, 'pitch', 40, 45),
  segment(0.3, 0.036, 'pitch', -75, 60),
  segment(0.24, 0.024, 'pitch', -45, 50),
];

const leg = (mountZ: number, heading: number, phase: readonly [number, number]): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.36, -0.05, mountZ],
  heading,
  reach: 0.88,
  phase,
  segments: legSegments,
});

/** one arm with its hand turned in toward the middle; `side` 1 is the left one, `scale` sizes the hand */
const pincer = (side: 1 | -1, scale: number): AppendageDefinition => ({
  tip: 'pincer',
  bodyNode: 0,
  mount: [0.27 * side, -0.03, 0.24],
  heading: 42 * side,
  isMirrored: false,
  sway: 10,
  chargeSpread: 20 * side,
  chargeLift: 30,
  // a chain that is not mirrored counts its yaw as the left one does, so the right arm turns the other way
  segments: [
    segment(0.22 * scale, 0.06 * scale, 'yaw', 0),
    segment(0.22 * scale, 0.065 * scale, 'pitch', 0, 20),
    segment(0.2 * scale, 0.07 * scale, 'yaw', -55 * side),
    { ...segment(0.22 * scale, 0.085 * scale, 'yaw', -35 * side), swell: 0.55 },
  ],
  tipThickness: 0.085 * scale,
});

/** short stalks standing up from the front edge, each carrying an eye */
const eyeStalks: AppendageDefinition = {
  tip: 'eye',
  bodyNode: 0,
  mount: [0.11, 0.08, 0.27],
  heading: 20,
  isMirrored: true,
  sway: 8,
  twitch: 8,
  segments: [segment(0.04, 0.028, 'yaw', 0, 10), segment(0.15, 0.022, 'pitch', 65, 10)],
  // the radius of the eye
  tipThickness: 0.042,
};

/** Carcinus: wide flat shell, walks sideways, one pincer larger than the other. */
export const SHORE_CRAB: CreatureDefinition = {
  id: 'shoreCrab',
  stanceHeight: 0.26,
  body: [{ size: [0.9, 0.24, 0.62], spacing: 0 }],
  // alternating tetrapod
  legs: [leg(0.1, 62, [0, 0.5]), leg(0, 82, [0.5, 0]), leg(-0.1, 102, [0, 0.5]), leg(-0.19, 124, [0.5, 0])],
  appendages: [pincer(1, 1.3), pincer(-1, 0.85), eyeStalks],
  colors: { body: 0x4f5a30, legs: 0x6e6434, marking: 0x2a2e18 },
  gait: { swingFraction: 0.45, maxStride: 0.3, stepHeight: 0.12, sprintStride: 0.42, sprintStepHeight: 0.15, minCadence: 3 },
  // crabs hardly jump
  movement: { travelAngle: 90, speed: 3, sprintSpeed: 6, acceleration: 45, turnRate: 300, jumpSpeed: 4, sprintJumpSpeed: 5, chargeTime: 0.6 },
};
