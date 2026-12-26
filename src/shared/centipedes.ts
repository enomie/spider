import type { BodyNodeDefinition, CreatureDefinition, LegPairDefinition } from './creature-definition';

interface CentipedeShape {
  id: string;
  pairs: number;
  /** width, height, length of one body node */
  size: readonly [number, number, number];
  spacing: number;
  bend: number;
  /** total leg length at the first and the last pair */
  legLength: readonly [number, number];
  /** leg heading at the first and the last pair */
  heading: readonly [number, number];
  thickness: number;
  stanceHeight: number;
  /** delay of each pair's step against the one ahead, share of the gait cycle */
  wave: number;
  gait: CreatureDefinition['gait'];
  movement: CreatureDefinition['movement'];
}

const mix = (from: number, to: number, t: number): number => from + (to - from) * t;

/** One body node per leg pair; legs change evenly from head to tail and step one after another in a wave. */
function centipede(shape: CentipedeShape): CreatureDefinition {
  const body: BodyNodeDefinition[] = [];
  const legs: LegPairDefinition[] = [];
  for (let i = 0; i < shape.pairs; i++) {
    const t = i / (shape.pairs - 1);
    const length = mix(shape.legLength[0], shape.legLength[1], t);
    const phase = (((-i * shape.wave) % 1) + 1) % 1;
    body.push({ size: shape.size, spacing: i === 0 ? 0 : shape.spacing, ...(i > 0 && { bend: shape.bend }) });
    legs.push({
      bodyNode: i,
      mount: [shape.size[0] * 0.4, -0.02, 0],
      heading: mix(shape.heading[0], shape.heading[1], t),
      reach: length * 0.66,
      phase: [phase, (phase + 0.5) % 1],
      segments: [
        { length: length * 0.12, thickness: shape.thickness, joint: { axis: 'yaw', min: -50, max: 50, rest: 0 } },
        { length: length * 0.36, thickness: shape.thickness * 0.85, joint: { axis: 'pitch', min: -30, max: 85, rest: 45 } },
        { length: length * 0.34, thickness: shape.thickness * 0.65, joint: { axis: 'pitch', min: -140, max: -10, rest: -85 } },
        { length: length * 0.18, thickness: shape.thickness * 0.45, joint: { axis: 'pitch', min: -80, max: 40, rest: -25 } },
      ],
    });
  }
  const { id, stanceHeight, gait, movement } = shape;
  return { id, stanceHeight, body, legs, gait, movement };
}

/** Scutigera coleoptrata: very long legs, longest at the back, extremely fast. */
export const HOUSE_CENTIPEDE = centipede({
  id: 'houseCentipede',
  pairs: 15,
  size: [0.2, 0.13, 0.19],
  spacing: 0.15,
  bend: 14,
  legLength: [0.9, 1.5],
  heading: [40, 145],
  thickness: 0.022,
  stanceHeight: 0.22,
  wave: 0.13,
  gait: { swingFraction: 0.4, maxStride: 0.36, stepHeight: 0.12, sprintStride: 0.5, sprintStepHeight: 0.16, minCadence: 3 },
  movement: { speed: 6, sprintSpeed: 12, acceleration: 60, turnRate: 420, jumpSpeed: 6, sprintJumpSpeed: 8, chargeTime: 0.8 },
});

/** Scolopendra cingulata: long flexible body, short strong legs. */
export const BANDED_CENTIPEDE = centipede({
  id: 'bandedCentipede',
  pairs: 21,
  size: [0.3, 0.14, 0.24],
  spacing: 0.19,
  bend: 24,
  legLength: [0.55, 0.65],
  heading: [60, 125],
  thickness: 0.032,
  stanceHeight: 0.18,
  wave: 0.12,
  gait: { swingFraction: 0.4, maxStride: 0.2, stepHeight: 0.08, sprintStride: 0.28, sprintStepHeight: 0.11, minCadence: 3 },
  movement: { speed: 4, sprintSpeed: 8, acceleration: 45, turnRate: 360, jumpSpeed: 5, sprintJumpSpeed: 7, chargeTime: 0.8 },
});
