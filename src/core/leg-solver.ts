import { MathUtils, Vector3 } from 'three';
import type { SegmentDefinition } from '../shared/creature-definition';

const ITERATIONS = 24;
const TOLERANCE = 1e-4;
const UP = new Vector3(0, 1, 0);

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
const toFoot = new Vector3();
const toTarget = new Vector3();
const cross = new Vector3();

/**
 * Cyclic coordinate descent in joint-angle space, so joint ranges always hold. Starts from the rest angles, which keeps
 * the leg shape stable. `target` is in body space.
 */
export function solveLeg(leg: LegChain, target: Vector3, angles: number[], points: Vector3[]): void {
  leg.segments.forEach(({ joint }, i) => (angles[i] = joint.rest));
  const foot = points[leg.segments.length]!;
  computeLegPoints(leg, angles, points);

  for (let n = 0; n < ITERATIONS && foot.distanceTo(target) > TOLERANCE; n++) {
    for (let i = leg.segments.length - 1; i >= 0; i--) {
      const { joint } = leg.segments[i]!;
      if (joint.axis === 'yaw') {
        axis.copy(UP);
      } else {
        // normal of the vertical plane the segment lies in
        toFoot.subVectors(points[i + 1]!, points[i]!);
        const theta = Math.atan2(toFoot.x, toFoot.z);
        axis.set(-Math.cos(theta), 0, Math.sin(theta));
      }
      toFoot.subVectors(foot, points[i]!).projectOnPlane(axis);
      toTarget.subVectors(target, points[i]!).projectOnPlane(axis);
      let delta = MathUtils.radToDeg(Math.atan2(cross.crossVectors(toFoot, toTarget).dot(axis), toFoot.dot(toTarget)));
      if (joint.axis === 'yaw') delta *= leg.side;
      angles[i] = MathUtils.clamp(angles[i]! + delta, joint.min, joint.max);
      computeLegPoints(leg, angles, points);
    }
  }
}
