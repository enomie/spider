import { COCKCHAFER } from './cockchafer';
import { DRAGONFLY } from './dragonfly';
import { LIVING_SCALE, scaleCreature } from './creature-scale';
import { ANT_SOLDIER, ANT_WINGED, ANT_WORKER } from './ants';
import { SHORE_CRAB } from './crabs';
import { METAL_SPIDER } from './metal-spider';
import { SCIFI_MANTIS, SCIFI_TANKER, SCIFI_WARRIOR, toSciFiHarvestman, toSciFiScorpion } from './scifi-bugs';
import { BANDED_CENTIPEDE, HOUSE_CENTIPEDE } from './centipedes';
import { withMarking, withSkin, type AppendageDefinition, type CreatureDefinition, type EyeDefinition, type LegPairDefinition, type SegmentDefinition } from './creature-definition';

/** a segment whose joint may move `range` degrees to both sides of its rest angle */
const segment = (
  length: number,
  thickness: number,
  axis: 'yaw' | 'pitch',
  rest: number,
  range = 30,
): SegmentDefinition => ({ length, thickness, joint: { axis, min: rest - range, max: rest + range, rest } });

/** an eye and its mirror image */
const eyePair = (x: number, y: number, radius: number): EyeDefinition[] => [
  { at: [x, y], radius },
  { at: [-x, y], radius },
];

/** short feeling arms in front of the first legs; `scale` sizes them */
const palps = (mount: readonly [number, number, number], scale: number, thickness: number): AppendageDefinition => ({
  tip: 'palp',
  bodyNode: 0,
  mount,
  heading: 18,
  isMirrored: true,
  sway: 16,
  twitch: 18,
  chargeLift: 50,
  segments: [
    segment(0.1 * scale, thickness, 'yaw', 0),
    segment(0.16 * scale, thickness * 0.8, 'pitch', 25),
    segment(0.13 * scale, thickness * 0.6, 'pitch', -55),
    segment(0.1 * scale, thickness * 0.4, 'pitch', -20),
  ],
  tipThickness: thickness * 0.2,
});

/** two stout stumps below the eyes, each ending in a fang */
const chelicerae = (mount: readonly [number, number, number], length: number, thickness: number): AppendageDefinition => ({
  tip: 'fang',
  bodyNode: 0,
  mount,
  heading: 0,
  isMirrored: true,
  sway: 4,
  chargeSpread: 25,
  chargeLift: 20,
  segments: [segment(length * 0.3, thickness, 'yaw', 4, 10), segment(length, thickness, 'pitch', -45, 10)],
});

const wolfSegments: readonly SegmentDefinition[] = [
  { length: 0.18, thickness: 0.06, joint: { axis: 'yaw', min: -40, max: 40, rest: 0 } },
  { length: 0.5, thickness: 0.05, joint: { axis: 'pitch', min: -30, max: 80, rest: 35 } },
  { length: 0.5, thickness: 0.04, joint: { axis: 'pitch', min: -130, max: -10, rest: -70 } },
  { length: 0.3, thickness: 0.028, joint: { axis: 'pitch', min: -80, max: 40, rest: -30 } },
];

const wolfLeg = (mountZ: number, heading: number, phase: readonly [number, number], reach = 1.1): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.18, -0.04, mountZ],
  heading,
  reach,
  phase,
  segments: wolfSegments,
});

export const WOLF_SPIDER: CreatureDefinition = scaleCreature(withMarking(
  withMarking(
  withSkin(
    {
      id: 'wolfSpider',
      // the trial animal of the resolver
      isSolid: true,
      stanceHeight: 0.32,
      // grizzled grey brown
      colors: { body: 0x6e5c46, legs: 0x77654d, marking: 0xdccca6 },
      mottling: { dark: 0x21170f, light: 0xd2c3a2 },
      body: [
        { size: [0.5, 0.28, 0.6], spacing: 0 },
        { size: [0.56, 0.44, 0.78], spacing: 0.64 },
      ],
      // alternating tetrapod: two sets of four legs take turns
      legs: [
        wolfLeg(0.2, 35, [0, 0.5]),
        wolfLeg(0.07, 70, [0.5, 0]),
        wolfLeg(-0.07, 108, [0, 0.5]),
        wolfLeg(-0.2, 145, [0.5, 0], 1),
      ],
      appendages: [palps([0.11, -0.06, 0.23], 1.1, 0.032), chelicerae([0.055, -0.035, 0.26], 0.11, 0.045)],
      eyes: [
        ...eyePair(0.1, 0.12, 0.018),
        ...eyePair(0.28, 0.14, 0.018),
        ...eyePair(0.22, 0.46, 0.042),
        ...eyePair(0.46, 0.72, 0.028),
      ],
      gait: { swingFraction: 0.45, maxStride: 0.6, stepHeight: 0.18, sprintStride: 0.85, sprintStepHeight: 0.24, minCadence: 3 },
      movement: { speed: 3.5, sprintSpeed: 8, acceleration: 60, turnRate: 540, jumpSpeed: 12, sprintJumpSpeed: 15, chargeTime: 0.8 },
    },
    'fur',
  ),
  'stripe',
  ),
  'chevrons', { firstNode: 1 },
), LIVING_SCALE);

/** jumping spider legs: short and sturdy; `scale` sizes length and thickness of a pair */
const zebraSegments = (scale: number, thickness = 1): readonly SegmentDefinition[] =>
  wolfSegments.map((segment, i) => ({
    ...segment,
    length: [0.11, 0.3, 0.3, 0.18][i]! * scale,
    thickness: segment.thickness * thickness,
  }));

const zebraLeg = (
  mountZ: number,
  heading: number,
  phase: readonly [number, number],
  segments: readonly SegmentDefinition[],
): LegPairDefinition => ({ bodyNode: 0, mount: [0.15, -0.04, mountZ], heading, reach: 0.9, phase, segments });

export const ZEBRA_SPIDER: CreatureDefinition = scaleCreature(withMarking(
  withSkin(
    {
      id: 'zebraSpider',
      stanceHeight: 0.24,
      // salt and pepper
      colors: { body: 0x3b3530, legs: 0x3f3833, marking: 0xe4ded0 },
      mottling: { dark: 0x0e0c0a, light: 0x9d958a },
      body: [
        { size: [0.42, 0.3, 0.42], spacing: 0 },
        { size: [0.36, 0.3, 0.52], spacing: 0.44 },
      ],
      // strong front legs, long rear legs to push off with
      legs: [
        zebraLeg(0.13, 30, [0, 0.5], zebraSegments(1, 1.5)),
        zebraLeg(0.04, 72, [0.5, 0], zebraSegments(0.9)),
        zebraLeg(-0.05, 110, [0, 0.5], zebraSegments(0.95)),
        zebraLeg(-0.14, 148, [0.5, 0], zebraSegments(1.15)),
      ],
      appendages: [palps([0.11, -0.03, 0.17], 0.7, 0.032), chelicerae([0.05, -0.065, 0.17], 0.09, 0.042)],
      // two huge eyes look straight ahead
      eyes: [
        ...eyePair(0.29, 0.14, 0.066),
        ...eyePair(0.7, 0.26, 0.032),
        ...eyePair(0.66, 0.6, 0.018),
        ...eyePair(0.46, 0.79, 0.028),
      ],
      gait: { swingFraction: 0.45, maxStride: 0.21, stepHeight: 0.12, sprintStride: 0.32, sprintStepHeight: 0.16, minCadence: 4 },
      // the jump reaches about twenty body lengths
      movement: { speed: 3, sprintSpeed: 7, acceleration: 60, turnRate: 720, jumpSpeed: 14, sprintJumpSpeed: 17, chargeTime: 0.5 },
    },
    'fur',
  ),
  'bands', { firstNode: 1, isOnLegs: true },
), LIVING_SCALE);

/** harvestman legs: very long and thin, the knee far above the body; `scale` sizes the length of a pair */
const harvestmanSegments = (scale: number): readonly SegmentDefinition[] => [
  // a stout hip on a very thin leg
  { length: 0.1 * scale, thickness: 0.048, swell: 0.3, joint: { axis: 'yaw', min: -40, max: 40, rest: 0 } },
  { length: 0.9 * scale, thickness: 0.022, joint: { axis: 'pitch', min: -10, max: 85, rest: 55 } },
  { length: 0.6 * scale, thickness: 0.018, joint: { axis: 'pitch', min: -120, max: -15, rest: -65 } },
  { length: 1.1 * scale, thickness: 0.012, joint: { axis: 'pitch', min: -100, max: -5, rest: -55 } },
  { length: 0.3 * scale, thickness: 0.008, joint: { axis: 'pitch', min: -40, max: 60, rest: 5 } },
];

const harvestmanLeg = (
  mountZ: number,
  heading: number,
  phase: readonly [number, number],
  scale: number,
): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.12, -0.04, mountZ],
  heading,
  reach: 1.7 * scale,
  phase,
  segments: harvestmanSegments(scale),
});

export const HARVESTMAN: CreatureDefinition = scaleCreature({
  id: 'harvestman',
  backlight: 2.4,
  // dirty grey brown with darker legs; no red cast, also where light comes through
  colors: { body: 0xb8a67c, legs: 0x8a7a58, marking: 0x574a32 },
  translucency: { pigment: 0.7, luster: 0.15, tissue: 0xd6c496, innards: 0x6a5838, light: 0xd8c89c },
  stanceHeight: 0.55,
  // one rounded body without a waist: folded back, the eyes on a mound
  body: [{ size: [0.36, 0.3, 0.46], spacing: 0, skin: 'translucent', shape: 'turret', marking: 'granules' }],
  // the second pair is the longest
  legs: [
    harvestmanLeg(0.11, 32, [0, 0.5], 0.95),
    harvestmanLeg(0.04, 70, [0.5, 0], 1.25),
    harvestmanLeg(-0.04, 112, [0, 0.5], 0.9),
    harvestmanLeg(-0.11, 148, [0.5, 0], 1.05),
  ].map((leg) => ({ ...leg, skin: 'translucent' as const })),
  appendages: [palps([0.07, -0.06, 0.18], 0.9, 0.018), chelicerae([0.04, -0.03, 0.19], 0.08, 0.03)],
  // a single pair, one on each side of the mound
  eyes: eyePair(0.13, 0.89, 0.026),
  gait: { swingFraction: 0.4, maxStride: 0.8, stepHeight: 0.35, sprintStride: 1, sprintStepHeight: 0.45, minCadence: 1.8 },
  movement: { speed: 3, sprintSpeed: 6, acceleration: 30, turnRate: 360, jumpSpeed: 7, sprintJumpSpeed: 9, chargeTime: 0.8 },
}, LIVING_SCALE);

/** stout at the hip, fine at the foot; `scale` sizes the length of a pair */
const scorpionSegments = (scale: number): readonly SegmentDefinition[] => [
  segment(0.1 * scale, 0.055, 'yaw', 0, 40),
  segment(0.3 * scale, 0.045, 'pitch', 35, 45),
  segment(0.3 * scale, 0.033, 'pitch', -70, 60),
  segment(0.22 * scale, 0.02, 'pitch', -30, 50),
];

/** the legs grow longer toward the rear */
const scorpionLeg = (mountZ: number, heading: number, phase: readonly [number, number], scale: number): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.2, -0.04, mountZ],
  heading,
  reach: 0.65 * scale,
  phase,
  segments: scorpionSegments(scale),
  tipThickness: 0.006,
});

/** reach forward and outward, the hands turned back in */
const scorpionPincers: AppendageDefinition = {
  tip: 'pincer',
  bodyNode: 0,
  mount: [0.17, -0.01, 0.2],
  heading: 48,
  isMirrored: true,
  sway: 14,
  threatLift: 32,
  threatSpread: 8,
  segments: [
    segment(0.28, 0.05, 'yaw', 0),
    segment(0.28, 0.055, 'yaw', -40),
    // the bulging hand
    { ...segment(0.24, 0.07, 'yaw', -18), swell: 0.5 },
  ],
  // the hand stays thick up to its fingers
  tipThickness: 0.072,
};

/** width and height of the plates of the rear body, front to rear */
const scorpionPlates: readonly (readonly [number, number])[] = [
  [0.48, 0.19],
  [0.49, 0.19],
  [0.44, 0.18],
  [0.36, 0.16],
  [0.26, 0.14],
];

/** curls up from the rear and over the back, the stinger pointing forward and down */
const scorpionTail: AppendageDefinition = {
  tip: 'stinger',
  bodyNode: 5,
  mount: [0, 0.02, 0.01],
  heading: 180,
  isMirrored: false,
  sway: 18,
  // five rounded links, longer and thinner toward the end, then the venom bulb
  segments: [
    { ...segment(0.16, 0.066, 'pitch', 22, 20), swell: 0.2 },
    { ...segment(0.17, 0.062, 'pitch', 32, 20), swell: 0.2 },
    { ...segment(0.18, 0.057, 'pitch', 32, 20), swell: 0.2 },
    { ...segment(0.2, 0.052, 'pitch', 34, 20), swell: 0.2 },
    { ...segment(0.23, 0.046, 'pitch', 38, 20), swell: 0.2 },
    { ...segment(0.16, 0.038, 'pitch', 55, 20), swell: 1.1 },
  ],
  tipThickness: 0.018,
};

export const SCORPION: CreatureDefinition = scaleCreature(withSkin(
  {
    id: 'scorpion',
    stanceHeight: 0.2,
    // blue black
    colors: { body: 0x1b222e, legs: 0x1f2734, marking: 0xc98a3a },
    // flat front body and a rear body of overlapping plates that narrows, carried low and rigid
    body: [
      { size: [0.5, 0.2, 0.46], spacing: 0, shape: 'shield' },
      ...scorpionPlates.map(([width, height], i) => ({
        size: [width, height, 0.2] as const,
        spacing: i === 0 ? 0.28 : 0.12,
        shape: 'plate' as const,
      })),
    ],
    legs: [
      scorpionLeg(0.12, 42, [0, 0.5], 0.85),
      scorpionLeg(0.02, 75, [0.5, 0], 0.95),
      scorpionLeg(-0.08, 108, [0, 0.5], 1.05),
      scorpionLeg(-0.18, 142, [0.5, 0], 1.15),
    ],
    appendages: [scorpionPincers, scorpionTail, chelicerae([0.045, -0.03, 0.21], 0.08, 0.032)],
    // a pair in the middle of the shield and small ones at the front corners
    eyes: [...eyePair(0.13, 0.91, 0.025), ...eyePair(0.6, 0.3, 0.014), ...eyePair(0.72, 0.22, 0.012)],
    gait: { swingFraction: 0.4, maxStride: 0.28, stepHeight: 0.09, sprintStride: 0.42, sprintStepHeight: 0.12, minCadence: 3 },
    // scorpions hardly jump
    movement: { speed: 3, sprintSpeed: 6, acceleration: 40, turnRate: 360, jumpSpeed: 4, sprintJumpSpeed: 5, chargeTime: 0.6 },
  },
  'gloss',
), LIVING_SCALE);

export const SCIFI_SCORPION = toSciFiScorpion(SCORPION);
/** brings the knees, its highest point, to about thirty meters */
const SCIFI_HARVESTMAN_GROWTH = 29;
export const SCIFI_HARVESTMAN = scaleCreature(toSciFiHarvestman(HARVESTMAN), SCIFI_HARVESTMAN_GROWTH);

export const PRESETS: readonly CreatureDefinition[] = [WOLF_SPIDER, ZEBRA_SPIDER, HARVESTMAN, SCORPION, HOUSE_CENTIPEDE, BANDED_CENTIPEDE, ANT_WORKER, ANT_SOLDIER, ANT_WINGED, DRAGONFLY, COCKCHAFER, SHORE_CRAB, METAL_SPIDER, SCIFI_WARRIOR, SCIFI_SCORPION, SCIFI_HARVESTMAN, SCIFI_TANKER, SCIFI_MANTIS];
