import { scaleCreature } from './creature-scale';
import { segment } from './centipedes';
import type { AppendageDefinition, CreatureDefinition, LegPairDefinition } from './creature-definition';

/** hip swivel, thigh up to a high knee, long shin down, short ankle */
const legSegments = [
  segment(0.14, 0.1, 'yaw', 0, 40),
  segment(0.36, 0.09, 'pitch', 40, 45),
  segment(0.42, 0.08, 'pitch', -85, 55),
  segment(0.14, 0.065, 'pitch', -30, 45),
];

const leg = (mountZ: number, heading: number, phase: readonly [number, number]): LegPairDefinition => ({
  bodyNode: 0,
  mount: [0.27, -0.06, mountZ],
  heading,
  reach: 0.78,
  phase,
  segments: legSegments,
  tipThickness: 0.055,
  skin: 'enamel',
  marking: 'seams',
  hasPads: true,
});

/** short arms under the front, each ending in two gripping fingers */
const arms: AppendageDefinition = {
  tip: 'pincer',
  bodyNode: 0,
  mount: [0.14, -0.13, 0.26],
  heading: 20,
  isMirrored: true,
  sway: 6,
  chargeLift: 25,
  segments: [segment(0.1, 0.045, 'yaw', 0), segment(0.16, 0.04, 'pitch', -15, 20), segment(0.14, 0.05, 'yaw', -25)],
  tipThickness: 0.045,
  skin: 'metal',
  color: 0xd5dae0,
};

/** An original mechanical spider: a lens dome in front, a tall pod behind, four jointed legs. */
/** brings the highest point of the machine to two meters */
const METAL_SPIDER_SCALE = 2.53;

export const METAL_SPIDER: CreatureDefinition = scaleCreature({
  id: 'metalSpider',
  stanceHeight: 0.42,
  colors: { body: 0x1d5fc4, legs: 0x2a6fd6, joints: 0xb9c0c8, marking: 0x0b1830 },
  body: [
    { size: [0.62, 0.42, 0.6], spacing: 0, shape: 'dome', skin: 'enamel', marking: 'seams' },
    { size: [0.66, 0.74, 0.66], spacing: 0.7, shape: 'pod', skin: 'enamel', marking: 'seams', hasCoupling: true },
  ],
  // a trot: diagonal legs step together
  legs: [leg(0.14, 48, [0, 0.5]), leg(-0.14, 132, [0.5, 0])],
  appendages: [arms],
  // one wide lens between two small ones
  eyes: [
    { at: [0, 0.36], radius: 0.12 },
    { at: [0.62, 0.16], radius: 0.075 },
    { at: [-0.62, 0.16], radius: 0.075 },
  ],
  jointSkin: 'metal',
  jointSize: 1.3,
  hasLenses: true,
  gait: { swingFraction: 0.4, maxStride: 0.36, stepHeight: 0.14, sprintStride: 0.55, sprintStepHeight: 0.18, minCadence: 2.6 },
  movement: { speed: 4, sprintSpeed: 8, acceleration: 45, turnRate: 360, jumpSpeed: 9, sprintJumpSpeed: 11, chargeTime: 0.7 },
}, METAL_SPIDER_SCALE);
