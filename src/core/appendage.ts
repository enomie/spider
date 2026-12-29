import { MathUtils, Vector3 } from 'three';
import type { AppendageDefinition, CreatureDefinition } from '../shared/creature-definition';
import { computeIdleWave } from './idle-wave';
import { computeLegPoints, type LegChain } from './leg-solver';
import { WORLD_UP } from './math';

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

/** a short burst of shaking once per period, at different times left and right; degrees */
function computeShake(amount: number, side: number, time: number): number {
  const burst = Math.max(0, Math.sin(2 * Math.PI * time * TWITCH_RATE + side * 2)) ** 24;
  return amount * burst * Math.sin(2 * Math.PI * time * SHAKE_RATE);
}

/** swinging around their rest angles inside their ranges, then raised and spread by `charge` and `threat` */
function computeJointAngles({ definition, segments, side }: AppendageChain, time: number, cycle: number, charge: number, threat: number): number[] {
  const { sway, twitch = 0, chargeLift = 0, chargeSpread = 0, threatSpread = 0 } = definition;
  // the walk carries the sway on; left and right go against each other
  const lag = -cycle - (side === 1 ? 0 : 0.5);
  const share = sway / segments.length;
  const shake = computeShake(twitch, side, time);
  const lifted = segments.findIndex(({ joint }) => joint.axis === 'pitch');
  const spread = segments.findIndex(({ joint }) => joint.axis === 'yaw');
  return segments.map(({ joint }, i) => {
    let angle = joint.rest + share * computeIdleWave(time, 1 / SWAY_RATE, lag + i * SWAY_LAG);
    if (i > 0) angle += shake;
    angle = MathUtils.clamp(angle, joint.min, joint.max);
    // threatening may leave the calm joint range
    if (i === lifted) angle += chargeLift * charge;
    if (i === spread) angle += chargeSpread * charge + threatSpread * threat;
    return angle;
  });
}

/** tips the whole chain up about its mount, also one that has no joint to lift it */
function tipUp(points: Vector3[], degrees: number): void {
  const root = points[0]!;
  const axis = new Vector3().subVectors(points.at(-1)!, root).cross(WORLD_UP).normalize();
  for (const point of points.slice(1)) point.sub(root).applyAxisAngle(axis, MathUtils.degToRad(degrees)).add(root);
}

/**
 * Joint positions in the space of its body node. `time` in seconds and the gait `cycle` drive the sway, so it quickens
 * while walking. `charge` and `threat` 0..1 raise and spread the chain.
 */
export function computeAppendagePoints(chain: AppendageChain, time: number, cycle: number, charge: number, threat: number, points: Vector3[]): Vector3[] {
  computeLegPoints(chain, computeJointAngles(chain, time, cycle, charge, threat), points);
  const lift = (chain.definition.threatLift ?? 0) * threat;
  if (lift !== 0) tipUp(points, lift);
  return points;
}
