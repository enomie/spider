import { LIVING_SCALE, scaleCreature } from './creature-scale';
import { segment } from './centipedes';
import { withSkin, type AppendageDefinition, type CreatureDefinition, type LegPairDefinition } from './creature-definition';

/** flattened from front to back, ending in a sharp point */
const legSegments = [
  segment(0.1, 0.06, 'yaw', 0, 40),
  { ...segment(0.36, 0.058, 'pitch', 40, 45), flatness: 0.45, swell: 0.25 },
  { ...segment(0.3, 0.046, 'pitch', -75, 60), flatness: 0.4, swell: 0.2 },
  { ...segment(0.24, 0.03, 'pitch', -45, 50), flatness: 0.3 },
];

const leg = (mountZ: number, heading: number, phase: readonly [number, number]): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.36, -0.05, mountZ],
  heading,
  reach: 0.88,
  phase,
  segments: legSegments,
  tipThickness: 0.006,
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
  threatLift: 32,
  threatSpread: 22 * side,
  fingers: { length: 4.6, width: 0.58, isUpright: true, tipColor: 0x1c130c, hasTeeth: true },
  // a chain that is not mirrored counts its yaw as the left one does, so the right arm turns the other way
  segments: [
    segment(0.22 * scale, 0.06 * scale, 'yaw', 0),
    segment(0.22 * scale, 0.065 * scale, 'pitch', 0, 20),
    segment(0.2 * scale, 0.07 * scale, 'yaw', -55 * side),
    { ...segment(0.24 * scale, 0.1 * scale, 'yaw', -35 * side), swell: 0.45, flatness: 0.35 },
  ],
  tipThickness: 0.095 * scale,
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

/** short feelers between the eyes, forever flicking */
const antennae: AppendageDefinition = {
  tip: 'antenna',
  bodyNode: 0,
  mount: [0.045, 0.02, 0.31],
  heading: 14,
  isMirrored: true,
  sway: 14,
  twitch: 32,
  segments: [segment(0.05, 0.012, 'yaw', 0), segment(0.07, 0.009, 'pitch', 30), segment(0.08, 0.006, 'yaw', 30)],
};

/** two flat mouthparts under the front edge that keep working */
const mouthPalps: AppendageDefinition = {
  tip: 'palp',
  bodyNode: 0,
  mount: [0.05, -0.085, 0.27],
  heading: -4,
  isMirrored: true,
  sway: 14,
  twitch: 14,
  segments: [
    { ...segment(0.07, 0.03, 'pitch', -15, 20), flatness: 0.2 },
    segment(0.06, 0.02, 'pitch', -35, 25),
    segment(0.04, 0.012, 'yaw', -40, 20),
  ],
};

/** Carcinus: wide flat shell, walks sideways, one pincer larger than the other. */
export const SHORE_CRAB: CreatureDefinition = scaleCreature(withSkin(
{
  id: 'shoreCrab',
  stanceHeight: 0.26,
  body: [{ size: [0.9, 0.26, 0.64], spacing: 0, shape: 'carapace' }],
  // alternating tetrapod
  legs: [leg(0.1, 62, [0, 0.5]), leg(0, 82, [0.5, 0]), leg(-0.1, 102, [0, 0.5]), leg(-0.19, 124, [0.5, 0])],
  appendages: [pincer(1, 1.3), pincer(-1, 0.85), antennae, mouthPalps, eyeStalks],
  // olive brown with a paler belly and only faint rings on the legs
  colors: { body: 0x57602f, legs: 0x77693a, joints: 0x4a4022, marking: 0x2a2e18 },
  mottling: { dark: 0x252a12, light: 0xb9a56a, rings: 0.3 },
  jointSize: 0.95,
  gait: { swingFraction: 0.45, maxStride: 0.3, stepHeight: 0.12, sprintStride: 0.42, sprintStepHeight: 0.15, minCadence: 3 },
  // crabs hardly jump
  movement: { travelAngle: 90, speed: 3, sprintSpeed: 6, acceleration: 45, turnRate: 300, jumpSpeed: 4, sprintJumpSpeed: 5, chargeTime: 0.6 },
},
  'satin',
), LIVING_SCALE);
