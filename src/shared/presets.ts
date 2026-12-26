import { BANDED_CENTIPEDE, HOUSE_CENTIPEDE } from './centipedes';
import type { CreatureDefinition, LegPairDefinition, SegmentDefinition } from './creature-definition';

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

export const WOLF_SPIDER: CreatureDefinition = {
  id: 'wolfSpider',
  stanceHeight: 0.32,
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
  gait: { swingFraction: 0.45, maxStride: 0.45, stepHeight: 0.18, sprintStride: 0.65, sprintStepHeight: 0.24, minCadence: 3 },
  movement: { speed: 5, sprintSpeed: 11, acceleration: 60, turnRate: 540, jumpSpeed: 12, sprintJumpSpeed: 15, chargeTime: 0.8 },
};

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
): LegPairDefinition => ({ bodyNode: 0, mount: [0.15, -0.04, mountZ], heading, reach: 1.05, phase, segments });

export const ZEBRA_SPIDER: CreatureDefinition = {
  id: 'zebraSpider',
  stanceHeight: 0.24,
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
  gait: { swingFraction: 0.45, maxStride: 0.3, stepHeight: 0.12, sprintStride: 0.45, sprintStepHeight: 0.16, minCadence: 4 },
  // the jump reaches about twenty body lengths
  movement: { speed: 3, sprintSpeed: 7, acceleration: 60, turnRate: 720, jumpSpeed: 14, sprintJumpSpeed: 17, chargeTime: 0.5 },
};

export const PRESETS: readonly CreatureDefinition[] = [WOLF_SPIDER, ZEBRA_SPIDER, HOUSE_CENTIPEDE, BANDED_CENTIPEDE];
