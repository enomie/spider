import { LIVING_SCALE, scaleCreature } from './creature-scale';
import { withMarking, withSkin, type AppendageDefinition, type BodyNodeDefinition, type CreatureDefinition, type LegPairDefinition, type Skin } from './creature-definition';

interface CentipedeShape {
  id: string;
  /** of every body part */
  skin?: Skin;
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
  /** total length and thickness */
  antenna: readonly [number, number];
  forcipule: readonly [number, number];
  /** delay of each pair's step against the one ahead, share of the gait cycle */
  wave: number;
  gait: CreatureDefinition['gait'];
  movement: CreatureDefinition['movement'];
}

/** a segment whose joint may move `range` degrees to both sides of its rest angle */
export const segment = (length: number, thickness: number, axis: 'yaw' | 'pitch', rest: number, range = 25) => ({
  length,
  thickness,
  joint: { axis, min: rest - range, max: rest + range, rest },
});

/** rises from the front of the head, then arcs forward and slightly down */
const antennae = ([length, thickness]: readonly [number, number], mount: readonly [number, number, number]): AppendageDefinition => ({
  tip: 'antenna',
  bodyNode: 0,
  mount,
  heading: 24,
  isMirrored: true,
  sway: 30,
  twitch: 14,
  chargeLift: 25,
  segments: [
    segment(length * 0.1, thickness, 'yaw', 0),
    segment(length * 0.25, thickness * 0.85, 'pitch', 32),
    segment(length * 0.25, thickness * 0.65, 'pitch', -14),
    segment(length * 0.22, thickness * 0.5, 'pitch', -16),
    segment(length * 0.18, thickness * 0.3, 'pitch', -12),
  ],
  tipThickness: thickness * 0.08,
});

/** reach out from the sides of the head and curve in toward each other */
const forcipules = ([length, thickness]: readonly [number, number], mount: readonly [number, number, number]): AppendageDefinition => ({
  tip: 'forcipule',
  bodyNode: 0,
  mount,
  heading: 55,
  isMirrored: true,
  sway: 8,
  chargeSpread: 30,
  segments: [
    segment(length * 0.4, thickness, 'yaw', 0, 10),
    segment(length * 0.35, thickness * 0.85, 'yaw', -65, 10),
    segment(length * 0.25, thickness * 0.6, 'yaw', -50, 10),
  ],
});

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
  const { id, skin, stanceHeight, gait, movement } = shape;
  const [width, , length] = shape.size;
  const appendages = [
    antennae(shape.antenna, [width * 0.22, 0.02, length * 0.45]),
    forcipules(shape.forcipule, [width * 0.38, -0.03, length * 0.3]),
  ];
  const definition = { id, stanceHeight, body, legs, appendages, gait, movement };
  return skin ? withSkin(definition, skin) : definition;
}

const houseShape = centipede({
  id: 'houseCentipede',
  pairs: 15,
  size: [0.2, 0.13, 0.19],
  spacing: 0.15,
  bend: 14,
  legLength: [0.9, 1.5],
  heading: [40, 145],
  thickness: 0.022,
  stanceHeight: 0.22,
  antenna: [1.2, 0.012],
  forcipule: [0.18, 0.025],
  wave: 0.13,
  gait: { isOverlapping: true, swingFraction: 0.4, maxStride: 0.36, stepHeight: 0.12, sprintStride: 0.5, sprintStepHeight: 0.16, minCadence: 3 },
  movement: { speed: 6, sprintSpeed: 12, acceleration: 60, turnRate: 420, jumpSpeed: 6, sprintJumpSpeed: 8, chargeTime: 0.8 },
});

/** Scutigera coleoptrata: very long legs, longest at the back, extremely fast. */
export const HOUSE_CENTIPEDE: CreatureDefinition = scaleCreature({
  ...houseShape,
  body: houseShape.body.map((node) => ({ ...node, marking: 'stripes' })),
  legs: houseShape.legs.map((leg) => ({ ...leg, marking: 'bands', skin: 'translucent' })),
  translucency: { pigment: 0.55, luster: 0.4 },
  bandSpacing: 2.2,
  colors: { body: 0xa88a45, legs: 0xdcc68c, marking: 0x2a2038 },
}, LIVING_SCALE);

/** Scolopendra cingulata: long flexible body, short strong legs. */
export const BANDED_CENTIPEDE: CreatureDefinition = scaleCreature(withMarking(
  centipede({
    id: 'bandedCentipede',
    skin: 'gloss',
    pairs: 21,
    size: [0.3, 0.14, 0.24],
    spacing: 0.19,
    bend: 24,
    legLength: [0.55, 0.65],
    heading: [60, 125],
    thickness: 0.032,
    stanceHeight: 0.18,
    antenna: [0.65, 0.022],
    forcipule: [0.28, 0.045],
    wave: 0.12,
    gait: { isOverlapping: true, swingFraction: 0.4, maxStride: 0.2, stepHeight: 0.08, sprintStride: 0.28, sprintStepHeight: 0.11, minCadence: 3 },
    movement: { speed: 4, sprintSpeed: 8, acceleration: 45, turnRate: 360, jumpSpeed: 5, sprintJumpSpeed: 7, chargeTime: 0.8 },
  }),
  'bands',
), LIVING_SCALE);
