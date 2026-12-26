import { MathUtils, Vector3 } from 'three';
import type { AppendageDefinition, CreatureDefinition } from '../shared/creature-definition';
import { computeLegPoints, type LegChain } from './leg-solver';

/** sway cycles per second of a standing creature */
const SWAY_RATE = 0.35;
/** shift of the sway from one segment to the next, in cycles */
const SWAY_LAG = 0.12;

export interface AppendageChain extends LegChain {
  definition: AppendageDefinition;
}

/** One chain per appendage, two for a mirrored one (left, then right). Same order as `pose.appendages`. */
export const expandAppendages = (definition: CreatureDefinition): AppendageChain[] =>
  (definition.appendages ?? []).flatMap((appendage) =>
    (appendage.isMirrored ? ([1, -1] as const) : ([1] as const)).map((side) => {
      const [x, y, z] = appendage.mount;
      return {
        definition: appendage,
        mount: new Vector3(x * side, y, z),
        side,
        heading: appendage.heading,
        segments: appendage.segments,
      };
    }),
  );

/**
 * Joint positions in the space of its body node. The joints swing around their rest angles, inside their ranges;
 * `time` in seconds and the gait `cycle` drive the sway, so it quickens while walking.
 */
export function computeAppendagePoints(chain: AppendageChain, time: number, cycle: number, points: Vector3[]): Vector3[] {
  const phase = time * SWAY_RATE + cycle + (chain.side === 1 ? 0 : 0.5);
  const share = chain.definition.sway / chain.segments.length;
  const angles = chain.segments.map(({ joint }, i) =>
    MathUtils.clamp(joint.rest + share * Math.sin(2 * Math.PI * (phase - i * SWAY_LAG)), joint.min, joint.max),
  );
  return computeLegPoints(chain, angles, points);
}
