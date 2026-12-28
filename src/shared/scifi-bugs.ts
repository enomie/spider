/** Invented armored bugs in desert war colors. */
import { segment } from './centipedes';
import { LIVING_SCALE, scaleCreature } from './creature-scale';
import { withMarking, withSkin, type AppendageDefinition, type CreatureDefinition, type LegPairDefinition, type SegmentDefinition } from './creature-definition';

/** The scorpion in rust red and black armor with an orange stinger. */
export function toSciFiScorpion(scorpion: CreatureDefinition): CreatureDefinition {
  return withSkin(
    {
      ...scorpion,
      id: 'scifiScorpion',
      colors: { body: 0x8c2a10, legs: 0x76220e, joints: 0x140c0a, marking: 0xe8701a },
      mottling: { dark: 0x0b0706, light: 0xd8742e },
      // toothed, edged pincers
      appendages: scorpion.appendages!.map((appendage) =>
        appendage.tip === 'pincer'
          ? {
              ...appendage,
              fingers: { length: 4.8, width: 0.56, tipColor: 0x0e0807, hasTeeth: true },
              segments: appendage.segments.map((part) => ({ ...part, flatness: 0.4 })),
            }
          : appendage,
      ),
    },
    'lacquer',
  );
}

/** The harvestman in opaque armor: red body, black legs with ocher rings, sharp feet and green glowing eyes. */
export function toSciFiHarvestman(harvestman: CreatureDefinition): CreatureDefinition {
  const opaque = { ...harvestman };
  delete opaque.translucency;
  delete opaque.backlight;
  return withMarking(
    withSkin(
      {
        ...opaque,
        id: 'scifiHarvestman',
        colors: { body: 0x74190f, legs: 0x17110e, joints: 0x0b0807, marking: 0xcf932c },
        legs: harvestman.legs.map((leg) => ({ ...leg, tipThickness: 0.001 })),
        eyes: harvestman.eyes!.map((eye) => ({ ...eye, radius: eye.radius * 1.6 })),
        eyeOrb: 0xe6d6a6,
        bandSpacing: 2.2,
      },
      'lacquer',
    ),
    'bands',
    // the body keeps its grainy surface
    { firstNode: harvestman.body.length, isOnLegs: true },
  );
}

/** long, edged legs with high knees, ending in a spike */
const warriorSegments: readonly SegmentDefinition[] = [
  segment(0.14, 0.092, 'yaw', 0, 40),
  { ...segment(0.52, 0.078, 'pitch', 45, 45), flatness: 0.35, swell: 0.25 },
  { ...segment(0.54, 0.064, 'pitch', -90, 55), flatness: 0.35, swell: 0.3 },
  { ...segment(0.36, 0.044, 'pitch', -30, 45), flatness: 0.25 },
];

const warriorLeg = (mountZ: number, heading: number, phase: readonly [number, number]): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.19, -0.08, mountZ],
  heading,
  reach: 1,
  phase,
  segments: warriorSegments,
  tipThickness: 0.005,
});

/** raised high beside the head, the blades pointing forward and down; they never touch the ground */
const bladeArms: AppendageDefinition = {
  tip: 'blade',
  bodyNode: 0,
  mount: [0.2, 0.08, 0.06],
  heading: 40,
  isMirrored: true,
  sway: 9,
  twitch: 8,
  threatLift: 24,
  threatSpread: 18,
  segments: [
    segment(0.12, 0.065, 'yaw', 0),
    { ...segment(0.4, 0.068, 'pitch', 68, 20), swell: 0.3, flatness: 0.3 },
    { ...segment(0.34, 0.06, 'pitch', -55, 20), swell: 0.3, flatness: 0.3 },
    { ...segment(0.22, 0.052, 'pitch', -38, 20), flatness: 0.4 },
  ],
  tipThickness: 0.056,
};

/** two heavy curved jaws under the head */
const jaws: AppendageDefinition = {
  tip: 'mandible',
  bodyNode: 0,
  mount: [0.1, -0.1, 0.28],
  heading: 24,
  isMirrored: true,
  sway: 6,
  chargeSpread: 20,
  threatSpread: 22,
  segments: [segment(0.17, 0.078, 'yaw', 0, 15), segment(0.21, 0.068, 'pitch', -20, 15), segment(0.14, 0.055, 'yaw', -40, 15)],
  tipThickness: 0.046,
};

/** brings the highest point, the raised blades, to about six meters */
const WARRIOR_SCALE = 5.33;

export const SCIFI_WARRIOR: CreatureDefinition = scaleCreature(withSkin(
  {
    id: 'scifiWarrior',
    stanceHeight: 0.52,
    // charred shell and ocher legs, broken up by dark and sandy blotches; dark red weapons
    colors: { body: 0x3d150f, legs: 0x8f6a3c, joints: 0x1a1210, marking: 0x8e2012 },
    mottling: { dark: 0x0c0908, light: 0xd9a862 },
    body: [
      { size: [0.62, 0.44, 0.8], spacing: 0, shape: 'crest' },
      { size: [0.44, 0.34, 0.62], spacing: 0.6, shape: 'gaster' },
    ],
    // four walking legs, diagonal pairs take turns
    legs: [warriorLeg(0.08, 48, [0, 0.5]), warriorLeg(-0.12, 128, [0.5, 0])],
    appendages: [bladeArms, jaws],
    eyeOrb: 0xb0486e,
    eyes: [
      { at: [0.45, 0.2], radius: 0.038 },
      { at: [-0.45, 0.2], radius: 0.038 },
    ],
    gait: { swingFraction: 0.35, maxStride: 0.4, stepHeight: 0.22, sprintStride: 0.85, sprintStepHeight: 0.3, minCadence: 2.8 },
    movement: { speed: 4, sprintSpeed: 9, acceleration: 45, turnRate: 420, jumpSpeed: 8, sprintJumpSpeed: 11, chargeTime: 0.7 },
  },
  'lacquer',
), WARRIOR_SCALE);

/** thick pillar legs with high knees */
const tankerSegments: readonly SegmentDefinition[] = [
  segment(0.22, 0.17, 'yaw', 0, 40),
  { ...segment(0.62, 0.14, 'pitch', 45, 45), swell: 0.35, flatness: 0.2 },
  { ...segment(0.66, 0.115, 'pitch', -95, 55), swell: 0.4, flatness: 0.2 },
  { ...segment(0.42, 0.08, 'pitch', -30, 45), swell: 0.15 },
];

const tankerLeg = (mountZ: number, heading: number, phase: readonly [number, number]): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.42, -0.16, mountZ],
  heading,
  reach: 1.2,
  phase,
  segments: tankerSegments,
  tipThickness: 0.03,
});

const tankerJaws: AppendageDefinition = {
  ...jaws,
  mount: [0.2, -0.18, 0.4],
  segments: [segment(0.24, 0.13, 'yaw', 0, 15), segment(0.3, 0.11, 'pitch', -25, 15), segment(0.2, 0.09, 'yaw', -40, 15)],
  tipThickness: 0.07,
};

/** written at its own size, then grown */
const TANKER_SCALE = 1.3;

export const SCIFI_TANKER: CreatureDefinition = scaleCreature(withSkin(
  {
    id: 'scifiTanker',
    stanceHeight: 0.72,
    // blue gray steel with a color shift, dark joints and pale jaws
    colors: { body: 0x333d46, legs: 0x252c33, joints: 0x0b0d10, marking: 0x8a8272 },
    mottling: { dark: 0x07090b, light: 0x7c858a, rings: 0.8 },
    // a low head shield ahead of a high domed armor and a blunt rear
    body: [
      { size: [0.86, 0.54, 0.96], spacing: 0, shape: 'crest', marking: 'granules' },
      { size: [1.5, 1.1, 1.5], spacing: 0.9, shape: 'plate', marking: 'granules' },
      { size: [1.0, 0.7, 0.8], spacing: 0.9, shape: 'plate', marking: 'granules' },
    ],
    // six legs, two sets of three take turns
    legs: [tankerLeg(0.22, 40, [0, 0.5]), tankerLeg(-0.06, 90, [0.5, 0]), tankerLeg(-0.34, 138, [0, 0.5])],
    jointSize: 0.9,
    // too thick for light to come through
    backlight: 0,
    appendages: [tankerJaws],
    eyeOrb: 0x5b86d6,
    eyes: [
      { at: [0.55, 0.3], radius: 0.11 },
      { at: [-0.55, 0.3], radius: 0.11 },
    ],
    gait: { swingFraction: 0.35, maxStride: 0.5, stepHeight: 0.24, sprintStride: 0.7, sprintStepHeight: 0.3, minCadence: 2 },
    // too heavy to jump far
    movement: { speed: 3, sprintSpeed: 6, acceleration: 20, turnRate: 180, jumpSpeed: 4, sprintJumpSpeed: 5, chargeTime: 1 },
  },
  'lacquer',
), TANKER_SCALE);

/** walking legs of the mantis: thin, with high knees */
const mantisSegments: readonly SegmentDefinition[] = [
  segment(0.1, 0.05, 'yaw', 0, 40),
  { ...segment(0.52, 0.042, 'pitch', 40, 45), flatness: 0.3, swell: 0.2 },
  { ...segment(0.54, 0.034, 'pitch', -90, 55), flatness: 0.3 },
  segment(0.34, 0.022, 'pitch', -25, 45),
];

/** both pairs hang on the rear part of the thorax */
const mantisLeg = (mountZ: number, heading: number, phase: readonly [number, number]): LegPairDefinition => ({
  bodyNode: 2,
  mount: [0.13, -0.05, mountZ],
  heading,
  reach: 0.95,
  phase,
  segments: mantisSegments,
  tipThickness: 0.004,
});

/** folded before the breast: hip forward and down, thigh up, the toothed blade folded back along it */
const catchingArms: AppendageDefinition = {
  tip: 'blade',
  bodyNode: 1,
  mount: [0.09, -0.04, 0.24],
  heading: 20,
  isMirrored: true,
  sway: 7,
  twitch: 8,
  threatLift: 30,
  threatSpread: 26,
  color: 0x6e160e,
  fingers: { length: 6, width: 0.55, hasTeeth: true, tipColor: 0x1a0c08 },
  segments: [
    segment(0.1, 0.06, 'yaw', 0),
    segment(0.34, 0.055, 'pitch', -75, 20),
    { ...segment(0.4, 0.06, 'pitch', 100, 20), swell: 0.35, flatness: 0.45 },
    { ...segment(0.32, 0.042, 'pitch', -145, 20), flatness: 0.45 },
  ],
  tipThickness: 0.03,
};

const antennae: AppendageDefinition = {
  tip: 'antenna',
  bodyNode: 0,
  mount: [0.05, 0.09, 0.08],
  heading: 24,
  isMirrored: true,
  sway: 14,
  twitch: 12,
  segments: [segment(0.24, 0.012, 'pitch', 45, 15), segment(0.24, 0.009, 'pitch', -20, 15), segment(0.2, 0.007, 'pitch', -25, 15)],
  tipThickness: 0.003,
};

export const SCIFI_MANTIS: CreatureDefinition = scaleCreature(withSkin(
  {
    id: 'scifiMantis',
    stanceHeight: 0.46,
    // dark olive armor, ocher legs, dark red arms and amber glass eyes
    colors: { body: 0x3c3a14, legs: 0x8a6a2c, joints: 0x15120a, marking: 0x8e2012 },
    mottling: { dark: 0x0e0c06, light: 0xb89a4c },
    backlight: 0,
    // a small head high up, a long raised breast, the part with the legs and a slim abdomen
    body: [
      { size: [0.38, 0.24, 0.22], spacing: 0, rise: 0.5, slope: -20, shape: 'head' },
      { size: [0.17, 0.17, 0.68], spacing: 0.32, rise: 0.27, slope: 38 },
      { size: [0.28, 0.24, 0.46], spacing: 0.36, shape: 'plate' },
      { size: [0.36, 0.24, 0.9], spacing: 0.62, rise: 0.03, slope: -6, shape: 'gaster' },
    ],
    legs: [mantisLeg(0.25, 50, [0, 0.5]), mantisLeg(0.03, 130, [0.5, 0])],
    appendages: [catchingArms, antennae, { ...jaws, mount: [0.04, -0.08, 0.09], segments: [segment(0.05, 0.03, 'yaw', 0, 15), segment(0.07, 0.025, 'pitch', -40, 15)], tipThickness: 0.018 }],
    eyeGlass: 0xd8900f,
    eyes: [
      { at: [0.78, 0.3], radius: 0.075 },
      { at: [-0.78, 0.3], radius: 0.075 },
    ],
    gait: { swingFraction: 0.35, maxStride: 0.4, stepHeight: 0.2, sprintStride: 0.6, sprintStepHeight: 0.26, minCadence: 2.4 },
    // stalks calmly
    movement: { speed: 3, sprintSpeed: 7, acceleration: 30, turnRate: 360, jumpSpeed: 8, sprintJumpSpeed: 11, chargeTime: 0.7 },
  },
  'lacquer',
), LIVING_SCALE);
