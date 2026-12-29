import { MathUtils, Vector3 } from 'three';
import type { SegmentDefinition } from '../shared/creature-definition';
import { solveChain } from './ik';
import { WORLD_UP } from './math';

const ITERATIONS = 24;
const TOLERANCE = 1e-4;

export interface LegChain {
  mount: Vector3;
  /** +1 left, -1 right */
  side: 1 | -1;
  heading: number;
  segments: readonly SegmentDefinition[];
}

/** Joint positions from mount to foot in body space, for angles in degrees. Writes into `points`. */
export function computeLegPoints(leg: LegChain, angles: readonly number[], points: Vector3[]): Vector3[] {
  let heading = leg.heading;
  let pitch = 0;
  points[0]!.copy(leg.mount);
  leg.segments.forEach(({ length, joint }, i) => {
    if (joint.axis === 'yaw') heading += angles[i]!;
    else pitch += angles[i]!;
    const theta = leg.side * MathUtils.degToRad(heading);
    const phi = MathUtils.degToRad(pitch);
    points[i + 1]!
      .set(Math.sin(theta) * Math.cos(phi), Math.sin(phi), Math.cos(theta) * Math.cos(phi))
      .multiplyScalar(length)
      .add(points[i]!);
  });
  return points;
}

const axis = new Vector3();
const along = new Vector3();

/**
 * The IK core in the joint angles of a leg, so joint ranges always hold. Starts from the rest angles, which keeps the
 * leg shape stable. `target` is in body space.
 */
export function solveLeg(leg: LegChain, target: Vector3, angles: number[], points: Vector3[]): void {
  const { segments, side } = leg;
  segments.forEach(({ joint }, i) => (angles[i] = joint.rest));
  angles.length = segments.length;
  solveChain({
    angles,
    ranges: segments.map(({ joint }) => [joint.min, joint.max] as const),
    order: segments.map((_, i) => segments.length - 1 - i),
    place: () => computeLegPoints(leg, angles, points)[segments.length]!,
    hinge(i) {
      const isYaw = segments[i]!.joint.axis === 'yaw';
      if (isYaw) {
        axis.copy(WORLD_UP);
      } else {
        // normal of the vertical plane the segment lies in
        along.subVectors(points[i + 1]!, points[i]!);
        const theta = Math.atan2(along.x, along.z);
        axis.set(-Math.cos(theta), 0, Math.sin(theta));
      }
      return { pivot: points[i]!, axis, perRadian: MathUtils.RAD2DEG * (isYaw ? side : 1) };
    },
  }, target, { rounds: ITERATIONS, tolerance: TOLERANCE });
}
