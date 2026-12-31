import { MathUtils } from 'three';
/** Changes to a definition as the editor makes them. Every function returns a new, buildable definition. */
import type {
  BodyNodeDefinition,
  CreatureDefinition,
  GaitDefinition,
  JointDefinition,
  LegPairDefinition,
  MovementDefinition,
  SegmentDefinition,
} from './creature-definition';
import { nodeThicknesses } from './creature-definition';

export const LIMITS = {
  bodyNodes: { min: 1, max: 30 },
  pairsPerNode: { min: 0, max: 6 },
  legPairs: { min: 1, max: 40 },
  segments: { min: 1, max: 7 },
  angle: { min: -180, max: 180 },
  bend: { min: 0, max: 60 },
} as const;

/** a leg pair by index, or every pair at once */
export type PairSelection = number | 'all';

const clamp = (value: number, { min, max }: { min: number; max: number }): number =>
  MathUtils.clamp(value, min, max);
const count = (value: number, limits: { min: number; max: number }): number => clamp(Math.round(value), limits);
/** keeps lengths, speeds and the like away from zero */
const positive = (value: number): number => Math.max(0.01, value);

export const pairsOnNode = (definition: CreatureDefinition, node: number): number =>
  definition.legs.filter((leg) => leg.bodyNode === node).length;

const mapPairs = (
  definition: CreatureDefinition,
  selection: PairSelection,
  change: (pair: LegPairDefinition) => LegPairDefinition,
): CreatureDefinition => ({
  ...definition,
  legs: definition.legs.map((pair, i) => (selection === 'all' || selection === i ? change(pair) : pair)),
});

/** Splits the longest segment to add one, merges the last two to drop one: the total leg length stays. */
function resizeLeg(leg: LegPairDefinition, wanted: number): SegmentDefinition[] {
  const result = [...leg.segments];
  while (result.length < wanted) {
    let longest = 0;
    result.forEach((s, i) => (longest = s.length > result[longest]!.length ? i : longest));
    const segment = result[longest]!;
    const half = { ...segment, length: segment.length / 2 };
    const joint: JointDefinition = { axis: 'pitch', min: -40, max: 40, rest: 0 };
    // the new joint lies halfway, so its thickness does too
    const thickness = (segment.thickness + nodeThicknesses({ ...leg, segments: result })[longest + 1]!) / 2;
    result.splice(longest, 1, half, { ...half, thickness, joint });
  }
  while (result.length > wanted) {
    const last = result.pop()!;
    const before = result.pop()!;
    result.push({ ...before, length: before.length + last.length });
  }
  return result;
}

export const setSegmentCount = (d: CreatureDefinition, pair: PairSelection, wanted: number): CreatureDefinition =>
  mapPairs(d, pair, (leg) => ({ ...leg, segments: resizeLeg(leg, count(wanted, LIMITS.segments)) }));

export interface SegmentChange {
  length?: number;
  axis?: JointDefinition['axis'];
  min?: number;
  max?: number;
  rest?: number;
}

/** Changes one segment; the joint range stays ordered and keeps the rest angle inside. */
export function setSegment(
  d: CreatureDefinition,
  pair: PairSelection,
  index: number,
  change: SegmentChange,
): CreatureDefinition {
  return mapPairs(d, pair, (leg) => ({
    ...leg,
    segments: leg.segments.map((segment, i) => {
      if (i !== index) return segment;
      const { joint } = segment;
      const min = clamp(change.min ?? joint.min, LIMITS.angle);
      // whichever end was just edited pushes the other one along
      let max = clamp(change.max ?? joint.max, LIMITS.angle);
      let low = min;
      if (max < low) {
        if (change.max === undefined) max = low;
        else low = max;
      }
      const rest = clamp(change.rest ?? joint.rest, { min: low, max });
      return {
        ...segment,
        length: positive(change.length ?? segment.length),
        joint: { axis: change.axis ?? joint.axis, min: low, max, rest },
      };
    }),
  }));
}

export const setLeg = (
  d: CreatureDefinition,
  pair: PairSelection,
  change: { heading?: number; reach?: number },
): CreatureDefinition =>
  mapPairs(d, pair, (leg) => ({
    ...leg,
    heading: clamp(change.heading ?? leg.heading, { min: 0, max: 180 }),
    reach: positive(change.reach ?? leg.reach),
  }));

/** legs stay ordered from head to tail, which decides the head legs */
const inOrder = (legs: LegPairDefinition[]): LegPairDefinition[] => legs.sort((a, b) => a.bodyNode - b.bodyNode);

/** Spreads the pairs of one node evenly from front to back, taking turns in the gait. */
function arrange(pairs: LegPairDefinition[], node: BodyNodeDefinition): LegPairDefinition[] {
  if (pairs.length < 2) return pairs;
  return pairs.map((pair, i) => {
    const t = i / (pairs.length - 1);
    return {
      ...pair,
      mount: [pair.mount[0], pair.mount[1], node.size[2] * (0.35 - 0.7 * t)],
      heading: 35 + 110 * t,
    };
  });
}

export function setPairsOnNode(d: CreatureDefinition, node: number, wanted: number): CreatureDefinition {
  if (node < 0 || node >= d.body.length) return d;
  const target = d.body[node]!;
  const own = d.legs.filter((leg) => leg.bodyNode === node);
  const others = d.legs.filter((leg) => leg.bodyNode !== node);
  const lowest = Math.max(LIMITS.pairsPerNode.min, LIMITS.legPairs.min - others.length);
  const highest = Math.max(own.length, Math.min(LIMITS.pairsPerNode.max, LIMITS.legPairs.max - others.length));
  const next = count(wanted, { min: lowest, max: highest });
  if (next === own.length) return d;
  // new pairs look like the nearest existing one
  const model = own.at(-1) ?? [...d.legs].sort((a, b) => Math.abs(a.bodyNode - node) - Math.abs(b.bodyNode - node))[0]!;
  const pairs = Array.from({ length: next }, (_, i) => own[i] ?? { ...model, bodyNode: node });
  return { ...d, legs: inOrder([...others, ...arrange(pairs, target)]) };
}

/** Adds copies of the last body node with its legs, or cuts nodes off the tail. */
export function setBodyCount(d: CreatureDefinition, wanted: number): CreatureDefinition {
  const next = count(wanted, LIMITS.bodyNodes);
  const body = d.body.slice(0, next);
  let legs = d.legs.filter((leg) => leg.bodyNode < next);
  // cutting must not leave a creature without legs: the model moves to the new tail
  if (legs.length === 0) legs = [{ ...d.legs[0]!, bodyNode: next - 1 }];

  while (body.length < next) {
    const last = body.at(-1)!;
    const index = body.length;
    body.push({ ...last, spacing: last.spacing || last.size[2] });
    const copied = legs.filter((leg) => leg.bodyNode === index - 1);
    if (legs.length + copied.length > LIMITS.legPairs.max) continue;
    const before = legs.filter((leg) => leg.bodyNode === index - 2);
    legs = [
      ...legs,
      ...copied.map((leg, i): LegPairDefinition => {
        // carry the wave on: the same delay as between the two nodes before
        const delay = before[i]?.phase && leg.phase ? leg.phase[0] - before[i].phase[0] : 0.5;
        const wrap = (phase: number) => (((phase + delay) % 1) + 1) % 1;
        return { ...leg, bodyNode: index, ...(leg.phase && { phase: [wrap(leg.phase[0]), wrap(leg.phase[1])] as const }) };
      }),
    ];
  }
  // appendages of cut nodes move to the new tail end
  const appendages = d.appendages?.map((a) => ({ ...a, bodyNode: Math.min(a.bodyNode, next - 1) }));
  const wings = d.wings?.map((w) => ({ ...w, bodyNode: Math.min(w.bodyNode, next - 1) }));
  const wingCases = d.wingCases?.map((w) => ({ ...w, bodyNode: Math.min(w.bodyNode, next - 1) }));
  return { ...d, body, legs: inOrder(legs), ...(wingCases && { wingCases }), ...(appendages && { appendages }), ...(wings && { wings }) };
}

/** Bend range of every node behind the first; 0 makes the body rigid. A creature with a travel angle stays rigid. */
export const setBend = (d: CreatureDefinition, degrees: number): CreatureDefinition =>
  d.movement.travelAngle
    ? d
    : { ...d, body: d.body.map((node, i) => (i === 0 ? node : { ...node, bend: clamp(degrees, LIMITS.bend) })) };

export const setStanceHeight = (d: CreatureDefinition, height: number): CreatureDefinition => ({
  ...d,
  stanceHeight: positive(height),
});

export const setGait = (d: CreatureDefinition, key: keyof GaitDefinition, value: number): CreatureDefinition => ({
  ...d,
  gait: { ...d.gait, [key]: key === 'swingFraction' ? clamp(value, { min: 0.1, max: 0.5 }) : positive(value) },
});

export const setMovement = (
  d: CreatureDefinition,
  key: keyof MovementDefinition,
  value: number,
): CreatureDefinition => ({ ...d, movement: { ...d.movement, [key]: positive(value) } });
