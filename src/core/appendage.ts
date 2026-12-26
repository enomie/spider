import { MathUtils, Vector3 } from 'three';
import type { AppendageDefinition, CreatureDefinition } from '../shared/creature-definition';
import { computeLegPoints, type LegChain } from './leg-solver';

/** sway cycles per second of a standing creature */
const SWAY_RATE = 0.35;
/** shift of the sway from one segment to the next, in cycles */
const SWAY_LAG = 0.12;
/** twitch bursts per second, and shakes per second inside a burst */
const TWITCH_RATE = 0.6;
const SHAKE_RATE = 9;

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
 * `time` in seconds and the gait `cycle` drive the sway, so it quickens while walking. `threat` 0..1 raises and
 * spreads the chain.
 */
export function computeAppendagePoints(chain: AppendageChain, time: number, cycle: number, threat: number, points: Vector3[]): Vector3[] {
  const phase = time * SWAY_RATE + cycle + (chain.side === 1 ? 0 : 0.5);
  const share = chain.definition.sway / chain.segments.length;
  const { twitch = 0, chargeLift = 0, chargeSpread = 0 } = chain.definition;
  // a short burst once per period, at different times left and right
  const flick = Math.max(0, Math.sin(2 * Math.PI * time * TWITCH_RATE + chain.side * 2)) ** 24;
  const shake = twitch * flick * Math.sin(2 * Math.PI * time * SHAKE_RATE);
  const lifted = chain.segments.findIndex(({ joint }) => joint.axis === 'pitch');
  const spread = chain.segments.findIndex(({ joint }) => joint.axis === 'yaw');
  const angles = chain.segments.map(({ joint }, i) => {
    let angle = joint.rest + share * Math.sin(2 * Math.PI * (phase - i * SWAY_LAG));
    if (i > 0) angle += shake;
    angle = MathUtils.clamp(angle, joint.min, joint.max);
    // threatening may leave the calm joint range
    if (i === lifted) angle += chargeLift * threat;
    if (i === spread) angle += chargeSpread * threat;
    return angle;
  });
  return computeLegPoints(chain, angles, points);
}
