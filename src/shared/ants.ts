import { LIVING_SCALE, scaleCreature } from './creature-scale';
import { segment } from './centipedes';
import type { AppendageDefinition, ColorDefinition, CreatureDefinition, LegPairDefinition } from './creature-definition';

interface AntShape {
  id: string;
  /** width, height, length */
  head: readonly [number, number, number];
  thorax: readonly [number, number, number];
  gaster: readonly [number, number, number];
  stanceHeight: number;
  /** total leg length of the front, middle and rear pair */
  legLength: readonly [number, number, number];
  legThickness: number;
  /** total length and thickness */
  antenna: readonly [number, number];
  mandible: readonly [number, number];
  colors: ColorDefinition;
  gait: CreatureDefinition['gait'];
  movement: CreatureDefinition['movement'];
}

/** red wood ant: orange thorax and cheeks, nearly black crown and gaster */
const WOOD_ANT = { head: 0xa63c10, thorax: 0xb04612, gaster: 0x140e0b };
const WOOD_ANT_COLORS = { body: 0xa63c10, legs: 0x35170b, joints: 0x9c4214, marking: 0x1a0f0a };
const EYE_STRETCH = [0.75, 1.35, 1.15] as const;

/** length of the narrow node between thorax and gaster */
const WAIST = [0.08, 0.1, 0.12] as const;

/** elbowed: a long first segment rises from the face, the rest bends forward and down */
const antennae = ([length, thickness]: readonly [number, number], mount: readonly [number, number, number]): AppendageDefinition => ({
  tip: 'antenna',
  bodyNode: 0,
  mount,
  heading: 34,
  isMirrored: true,
  sway: 24,
  twitch: 16,
  chargeLift: 20,
  segments: [
    segment(length * 0.08, thickness, 'yaw', 0),
    segment(length * 0.37, thickness * 0.85, 'pitch', 48),
    { ...segment(length * 0.2, thickness * 0.7, 'pitch', -72), swell: 0.3 },
    { ...segment(length * 0.19, thickness * 0.6, 'pitch', -10), swell: 0.3 },
    { ...segment(length * 0.16, thickness * 0.55, 'pitch', -8), swell: 0.3 },
  ],
  tipThickness: thickness * 0.3,
});

/** reach forward from the lower corners of the head and curve in toward each other */
const mandibles = ([length, thickness]: readonly [number, number], mount: readonly [number, number, number]): AppendageDefinition => ({
  tip: 'mandible',
  bodyNode: 0,
  mount,
  heading: 30,
  isMirrored: true,
  sway: 6,
  chargeSpread: 30,
  segments: [segment(length * 0.55, thickness, 'yaw', 0, 10), segment(length * 0.45, thickness * 0.75, 'yaw', -50, 10)],
});

/** Head, thorax, waist and gaster; the legs all sit on the thorax and run in two tripods. */
function ant(shape: AntShape): CreatureDefinition {
  const { id, head, thorax, gaster, stanceHeight, legThickness, colors, gait, movement } = shape;
  const [headWidth, , headLength] = head;
  const leg = (i: 0 | 1 | 2): LegPairDefinition => {
    const length = shape.legLength[i];
    const phase = i === 1 ? 0.5 : 0;
    return {
      bodyNode: 1,
      mount: [thorax[0] * 0.4, -thorax[1] * 0.3, thorax[2] * [0.3, 0, -0.3][i]!],
      heading: [38, 92, 142][i]!,
      reach: length * 0.62,
      phase: [phase, 0.5 - phase],
      hasClaws: true,
      segments: [
        segment(length * 0.12, legThickness, 'yaw', 0, 40),
        { ...segment(length * 0.34, legThickness * 0.9, 'pitch', 38, 45), swell: 0.6 },
        { ...segment(length * 0.32, legThickness * 0.65, 'pitch', -78, 60), swell: 0.2 },
        segment(length * 0.22, legThickness * 0.45, 'pitch', -28, 50),
      ],
    };
  };
  return {
    id,
    stanceHeight,
    // the nodes almost touch, with the waist showing between thorax and gaster
    body: [
      { size: head, spacing: 0, shape: 'head', skin: 'lacquer', color: WOOD_ANT.head, marking: 'cap' },
      { size: thorax, spacing: (headLength + thorax[2]) * 0.48, shape: 'thorax', skin: 'translucent', color: WOOD_ANT.thorax },
      { size: WAIST, spacing: (thorax[2] + WAIST[2]) * 0.46, shape: 'scale', skin: 'translucent', color: WOOD_ANT.thorax },
      { size: gaster, spacing: (WAIST[2] + gaster[2]) * 0.46, shape: 'gaster', skin: 'lacquer', color: WOOD_ANT.gaster, marking: 'tergites' },
    ],
    legs: [leg(0), leg(1), leg(2)].map((pair) => ({ ...pair, skin: 'translucent' as const })),
    translucency: { pigment: 0.85, luster: 0.9, tissue: 0xd0621c, innards: 0x6a2808, light: 0xff8a30 },
    appendages: [
      antennae(shape.antenna, [headWidth * 0.17, head[1] * 0.2, headLength * 0.42]),
      mandibles(shape.mandible, [headWidth * 0.26, -head[1] * 0.25, headLength * 0.38]),
    ],
    // compound eyes at the sides of the head
    eyes: [
      { at: [0.86, 0.2], radius: 0.036, stretch: EYE_STRETCH },
      { at: [-0.86, 0.2], radius: 0.036, stretch: EYE_STRETCH },
    ],
    colors,
    gait,
    movement,
  };
}

/** slender and quick */
export const ANT_WORKER: CreatureDefinition = scaleCreature(ant({
  id: 'antWorker',
  head: [0.3, 0.22, 0.32],
  thorax: [0.2, 0.2, 0.42],
  gaster: [0.34, 0.3, 0.46],
  stanceHeight: 0.24,
  legLength: [0.72, 0.8, 0.98],
  legThickness: 0.032,
  antenna: [0.66, 0.018],
  mandible: [0.16, 0.034],
  colors: WOOD_ANT_COLORS,
  gait: { swingFraction: 0.45, maxStride: 0.32, stepHeight: 0.11, sprintStride: 0.46, sprintStepHeight: 0.15, minCadence: 3.5 },
  movement: { speed: 4, sprintSpeed: 8, acceleration: 55, turnRate: 600, jumpSpeed: 6, sprintJumpSpeed: 8, chargeTime: 0.6 },
}), LIVING_SCALE);

/** huge head and heavy mandibles, slower than the worker */
export const ANT_SOLDIER: CreatureDefinition = scaleCreature(ant({
  id: 'antSoldier',
  head: [0.56, 0.36, 0.5],
  thorax: [0.28, 0.26, 0.5],
  gaster: [0.42, 0.36, 0.56],
  stanceHeight: 0.28,
  legLength: [0.86, 0.94, 1.14],
  legThickness: 0.045,
  antenna: [0.72, 0.024],
  mandible: [0.34, 0.07],
  colors: WOOD_ANT_COLORS,
  gait: { swingFraction: 0.45, maxStride: 0.36, stepHeight: 0.12, sprintStride: 0.5, sprintStepHeight: 0.16, minCadence: 3 },
  movement: { speed: 3, sprintSpeed: 6, acceleration: 40, turnRate: 420, jumpSpeed: 5, sprintJumpSpeed: 7, chargeTime: 0.8 },
}), LIVING_SCALE);
