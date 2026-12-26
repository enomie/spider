import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';

/** how far above the body a downward probe starts: the highest ledge a foot steps onto directly */
const PROBE_UP = 0.35;
/** how far below the floor level of the body a probe reaches */
const PROBE_DEPTH = 0.45;

/** Questions about the surfaces of a Rapier world: any collider counts. */
export type Surface = ReturnType<typeof createSurface>;

export function createSurface(rapier: typeof RAPIER, world: RAPIER.World) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const direction = new Vector3();

  /** first surface on the straight line between two points */
  const cast = (from: Vector3, to: Vector3, point: Vector3, normal?: Vector3): boolean => {
    direction.subVectors(to, from);
    const length = direction.length();
    if (length === 0) return false;
    direction.divideScalar(length);
    Object.assign(ray.origin, { x: from.x, y: from.y, z: from.z });
    Object.assign(ray.dir, { x: direction.x, y: direction.y, z: direction.z });
    const hit = world.castRayAndGetNormal(ray, length, true);
    // a ray starting inside a collider reports distance 0 and no usable surface
    if (!hit || hit.timeOfImpact <= 0) return false;
    point.copy(direction).multiplyScalar(hit.timeOfImpact).add(from);
    normal?.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    return true;
  };

  const a = new Vector3();
  const b = new Vector3();
  const outward = new Vector3();
  const surfacePoint = new Vector3();

  /**
   * Ground for a foot near `body + reach`, tried in this order: a wall between body and foot, ground below the foot,
   * the side face behind an outer edge, ground further in. Hits the leg cannot reach from `anchor` are ignored.
   */
  const findFoothold = (
    body: Vector3,
    up: Vector3,
    reach: Vector3,
    height: number,
    anchor: Vector3,
    span: number,
    point: Vector3,
    normal: Vector3,
  ): boolean => {
    outward.copy(reach).addScaledVector(up, -reach.dot(up));
    const depth = height + PROBE_DEPTH;
    const found = (from: Vector3, to: Vector3): boolean =>
      cast(from, to, point, normal) && point.distanceTo(anchor) <= span;

    if (found(body, a.copy(body).add(outward))) return true;
    a.copy(body).add(outward).addScaledVector(up, PROBE_UP);
    if (found(a, b.copy(a).addScaledVector(up, -PROBE_UP - depth))) return true;
    // slanting back under the body: reaches around an edge the body is already past
    a.copy(body).add(outward);
    if (found(a, b.copy(body).addScaledVector(up, -depth))) return true;
    // two depths, so thin ledges are found as well as thick ones
    for (const below of [height + PROBE_DEPTH / 3, depth]) {
      a.copy(body).add(outward).addScaledVector(up, -below);
      if (found(a, b.copy(body).addScaledVector(up, -below))) return true;
    }
    return found(body, b.copy(body).addScaledVector(outward, 0.5).addScaledVector(up, -depth));
  };

  /** Keeps a point that moved from `from` to `to` on the free side and at least `clearance` away from surfaces. */
  const keepOutside = (from: Vector3, to: Vector3, clearance: number): void => {
    // the line check catches anything thinner than one tick of movement
    if (cast(from, to, a, b)) to.copy(a).addScaledVector(b, clearance);
    const nearest = world.projectPoint(to, true);
    if (!nearest) return;
    if (nearest.isInside) {
      to.copy(from);
      return;
    }
    surfacePoint.set(nearest.point.x, nearest.point.y, nearest.point.z);
    outward.subVectors(to, surfacePoint);
    const distance = outward.length();
    if (distance > 0 && distance < clearance) to.copy(surfacePoint).addScaledVector(outward, clearance / distance);
  };

  /** height of the ground under a point, searched downwards from `rise` above it; null without ground */
  const groundBelow = (from: Vector3, rise: number): number | null =>
    cast(a.copy(from).setY(from.y + rise), b.copy(from).setY(from.y - rise), outward) ? outward.y : null;

  /** distance from a point to the closest surface; 0 inside a collider */
  const distanceTo = (point: Vector3): number => {
    const nearest = world.projectPoint(point, true);
    if (!nearest) return Infinity;
    if (nearest.isInside) return 0;
    return surfacePoint.set(nearest.point.x, nearest.point.y, nearest.point.z).distanceTo(point);
  };

  return { cast, findFoothold, keepOutside, groundBelow, distanceTo };
}
