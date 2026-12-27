import { Matrix4, Quaternion, Ray, Vector3 } from 'three';
import { nodeThicknesses, type CreatureDefinition } from '../shared/creature-definition';
import type { CreaturePose } from './creature';

export interface LegHit {
  leg: number;
  /** first segment that would come off */
  segment: number;
  /** along the shot */
  distance: number;
  point: Vector3;
}

export interface SeveredPiece {
  leg: number;
  /** segments `from` up to, not including, `to` came off */
  from: number;
  to: number;
  /** world positions of the piece at the moment it came off, from the cut outward */
  points: Vector3[];
}

const UNIT = new Vector3(1, 1, 1);

/** distance along the ray to the ellipsoid of a body node, or Infinity */
function bodyDistance(ray: Ray, position: Vector3, orientation: Quaternion, size: readonly [number, number, number]): number {
  const toWorld = new Matrix4().compose(position, orientation, UNIT).scale(new Vector3(size[0] / 2, size[1] / 2, size[2] / 2));
  const local = ray.clone().applyMatrix4(toWorld.clone().invert());
  // `applyMatrix4` normalizes the direction, so the distance is taken in world space
  const along = local.direction.dot(local.origin.clone().negate());
  const miss = local.origin.clone().addScaledVector(local.direction, along).lengthSq();
  if (miss > 1) return Infinity;
  const entry = along - Math.sqrt(1 - miss);
  return entry < 0 ? Infinity : local.at(entry, new Vector3()).applyMatrix4(toWorld).distanceTo(ray.origin);
}

/**
 * The first leg segment a shot meets, or null if it meets none or the body first. A joint ball counts as the segment
 * that starts there. `margin` widens the legs, so thin ones can still be hit.
 */
export function hitLegs(definition: CreatureDefinition, pose: CreaturePose, origin: Vector3, direction: Vector3, margin = 0): LegHit | null {
  const ray = new Ray(origin.clone(), direction.clone().normalize());
  const jointSize = Math.max(1, definition.jointSize ?? 1);
  const onRay = new Vector3();
  const onSegment = new Vector3();
  // assigned in a callback, which type narrowing does not follow
  let nearest = null as LegHit | null;
  pose.legs.forEach(({ points, segmentCount }, leg) => {
    const thicknesses = nodeThicknesses(definition.legs[Math.floor(leg / 2)]!);
    const take = (segment: number): void => {
      const distance = onRay.distanceTo(ray.origin);
      if (nearest && distance >= nearest.distance) return;
      nearest = { leg, segment, distance, point: onRay.clone() };
    };
    for (let i = 0; i < segmentCount; i++) {
      // the ball first: it stands out over the ends of both segments
      ray.closestPointToPoint(points[i]!, onRay);
      if (onRay.distanceTo(points[i]!) <= thicknesses[i]! * jointSize + margin) take(i);
      const from = points[i]!;
      const to = points[i + 1]!;
      const miss = Math.sqrt(ray.distanceSqToSegment(from, to, onRay, onSegment));
      const share = from.distanceTo(onSegment) / Math.max(1e-6, from.distanceTo(to));
      if (miss <= thicknesses[i]! + (thicknesses[i + 1]! - thicknesses[i]!) * share + margin) take(i);
    }
  });
  const hit = nearest;
  if (!hit) return null;
  const isCovered = definition.body.some(
    ({ size }, i) => bodyDistance(ray, pose.bodyNodes[i]!, pose.bodyOrientations[i]!, size) < hit.distance,
  );
  return isCovered ? null : hit;
}
