/**
 * The penetration measure: how far each part of a body volume reaches into the world, and which way out. Asks only for
 * the nearest point of each collider nearby, which is exact however deep a part is.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import type { VolumePart } from './body-volume';
import { isWorld, type GroundFilter } from './surface';

/** looks along a capsule before the closest place on it is narrowed down, and steps of that */
const LOOKS = 4;
const NARROWING = 8;
const GOLDEN = 0.618;

export function createPenetration(rapier: typeof RAPIER, world: RAPIER.World, isGround: GroundFilter = isWorld) {
  const near: RAPIER.Collider[] = [];
  const collect = (collider: RAPIER.Collider): boolean => {
    if (isGround(collider)) near.push(collider);
    return true;
  };
  const middle = new Vector3();
  const reach = new Vector3();
  const at = new Vector3();
  const away = new Vector3();
  const local = new Vector3();
  const found = new Vector3();
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });

  /** distance from a point to the surface of a collider, negative inside; `away` is left pointing out of it */
  const distance = (collider: RAPIER.Collider, point: Vector3): number => {
    const hit = collider.projectPoint(point, false);
    if (!hit) return Infinity;
    let isInside = hit.isInside;
    // a height field is hollow: what has ground above it is under it
    if (collider.shapeType() === rapier.ShapeType.HeightField) {
      Object.assign(ray.origin, { x: point.x, y: point.y, z: point.z });
      isInside = collider.castRay(ray, 100, false) >= 0;
    }
    away.set(point.x - hit.point.x, point.y - hit.point.y, point.z - hit.point.z);
    const length = away.length();
    if (length > 1e-9) away.divideScalar(isInside ? -length : length);
    else away.set(0, 1, 0);
    return isInside ? -length : length;
  };

  /** depth of one capsule in one collider: distance along it to a convex shape has one low point */
  const capsuleDepth = (collider: RAPIER.Collider, { from, to, radius }: VolumePart): number => {
    let best = Infinity;
    let bestShare = 0;
    const look = (share: number): number => {
      const d = distance(collider, at.lerpVectors(from, to, share));
      if (d < best) {
        best = d;
        bestShare = share;
        found.copy(away);
      }
      return d;
    };
    for (let i = 0; i <= LOOKS; i++) look(i / LOOKS);
    if (best > radius + from.distanceTo(to) / LOOKS) return 0;
    let low = Math.max(0, bestShare - 1 / LOOKS);
    let high = Math.min(1, bestShare + 1 / LOOKS);
    for (let i = 0; i < NARROWING; i++) {
      const a = high - (high - low) * GOLDEN;
      const b = low + (high - low) * GOLDEN;
      if (look(a) < look(b)) high = b;
      else low = a;
    }
    return radius - best;
  };

  /** of an ellipsoid: how far it extends toward the surface against how far its middle is from it */
  const ellipsoidDepth = (collider: RAPIER.Collider, { position, rotation, half }: VolumePart): number => {
    const d = distance(collider, position);
    found.copy(away);
    local.copy(away).applyQuaternion(rotation.clone().invert()).multiply(half!);
    return local.length() - d;
  };

  /** depth of a part in the world, meters, 0 if clear; `normal` is left pointing out of the deepest collider */
  const depthOf = (part: VolumePart, normal?: Vector3): number => {
    const { from, to, radius, half, position } = part;
    if (half) {
      middle.copy(position);
      reach.setScalar(Math.max(half.x, half.y, half.z));
    } else {
      middle.addVectors(from, to).multiplyScalar(0.5);
      reach.subVectors(to, from);
      reach.set(Math.abs(reach.x), Math.abs(reach.y), Math.abs(reach.z)).multiplyScalar(0.5).addScalar(radius);
    }
    // further from the middle than the part extends: nothing to narrow down
    const bound = half ? reach.x : from.distanceTo(to) / 2 + radius;
    near.length = 0;
    world.collidersWithAabbIntersectingAabb(middle, reach, collect);
    let deepest = 0;
    for (const collider of near) {
      if (distance(collider, middle) > bound) continue;
      const depth = (half ? ellipsoidDepth(collider, part) : capsuleDepth(collider, part)) - part.give;
      if (depth <= deepest) continue;
      deepest = depth;
      normal?.copy(found);
    }
    return deepest;
  };

  const own = new Vector3();
  /** the deepest of many parts */
  const deepest = (parts: readonly VolumePart[], normal?: Vector3): { depth: number; part: VolumePart | null } => {
    let depth = 0;
    let deep: VolumePart | null = null;
    for (const part of parts) {
      if (!part.isPresent) continue;
      const d = depthOf(part, own);
      if (d <= depth) continue;
      depth = d;
      deep = part;
      normal?.copy(own);
    }
    return { depth, part: deep };
  };

  return { depthOf, deepest };
}
