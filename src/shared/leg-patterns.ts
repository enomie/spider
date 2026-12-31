/** The builds of leg that several creatures share; each brings its own measures. */
import { segment } from './centipedes';
import type { LegPairDefinition } from './creature-definition';

/** one part of an insect leg */
interface LegPart {
  /** of the total length of the leg */
  share: number;
  thickness: number;
  /** angle of its joint at rest, and how far it moves to both sides of it */
  rest: number;
  range: number;
  swell?: number;
}

/** An insect leg on the thorax, ending in claws: a hip that swings, then thigh, shin and foot that bend. */
export const createInsectLeg = (
  mount: LegPairDefinition['mount'],
  heading: number,
  length: number,
  /** how far out the foot rests, as a share of the length */
  reachShare: number,
  parts: readonly [hip: LegPart, thigh: LegPart, shin: LegPart, foot: LegPart],
): LegPairDefinition => ({
  bodyNode: 1,
  mount,
  heading,
  reach: length * reachShare,
  hasClaws: true,
  segments: parts.map(({ share, thickness, rest, range, swell }, i) => ({
    ...segment(length * share, thickness, i === 0 ? 'yaw' : 'pitch', rest, range),
    ...(swell === undefined ? {} : { swell }),
  })),
});

/** Legs alike all round the first body node: makes the pair mounted at `mountZ` and pointing to `heading`. */
export const createSideLegs =
  ([x, y]: readonly [number, number], shared: Omit<LegPairDefinition, 'bodyNode' | 'mount' | 'heading'>) =>
  (mountZ: number, heading: number): LegPairDefinition => ({ bodyNode: 0, mount: [x, y, mountZ], heading, ...shared });
