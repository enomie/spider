import { MathUtils, Quaternion, Vector3 } from 'three';
import type { BodyNodeDefinition } from '../shared/creature-definition';
import type { Surface } from './surface';

/** most a body node tilts about the joint ahead of it, radians */
const MAX_TILT = 0.7;
/** tilting one node changes where its lowest point is, so it takes a few passes */
const TILT_PASSES = 3;
/** how far a rigid node may drop by the head leaning, as a share of its distance to the head */
const REAR_DROP = 0.25;
/** how fast a tilt (radians) and the lift (meters) are given back, per second */
const TILT_RELEASE = 3;
const LIFT_RELEASE = 0.6;

export interface Part {
  position: Vector3;
  orientation: Quaternion;
}

/**
 * Keeps drawn body parts out of surfaces: a sunken node first turns away about the joint ahead of it, what is left is
 * made up by lifting the whole body. Both take effect at once and ease off slowly.
 */
export function createBodyClearance(body: readonly BodyNodeDefinition[], surface: Surface, scale = 1) {
  const tilts = body.map(() => 0);
  let lift = 0;
  const isRigid = body.map((_, i) => body.slice(1, i + 1).every(({ bend }) => !bend));

  const local = new Vector3();
  const lowest = new Vector3();
  const from = new Vector3();
  const hit = new Vector3();
  const inverse = new Quaternion();

  /** how far the surface stands above `point`, looked for up to `reach` above it */
  const depthAt = (point: Vector3, up: Vector3, reach: number): number =>
    surface.cast(from.copy(point).addScaledVector(up, reach), point, hit) ? hit.sub(point).dot(up) : 0;

  /**
   * depth of the ellipsoid of a node; `lowest` is left at its lowest point. `drop` is how much further it may have
   * sunk than it is high, so the surface is looked for that much higher.
   */
  const depthOf = ({ position, orientation }: Part, size: BodyNodeDefinition['size'], up: Vector3, drop = 0): number => {
    local.copy(up).applyQuaternion(inverse.copy(orientation).invert());
    const [a, b, c] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const extent = Math.hypot(local.x * a, local.y * b, local.z * c);
    local.set(local.x * a * a, local.y * b * b, local.z * c * c).divideScalar(-extent);
    lowest.copy(local).applyQuaternion(orientation).add(position);
    return depthAt(lowest, up, 2 * extent + drop);
  };

  const pivot = new Vector3();
  const forward = new Vector3();
  const side = new Vector3();
  const turn = new Quaternion();
  const swing = (part: Part): void => {
    part.position.sub(pivot).applyQuaternion(turn).add(pivot);
    part.orientation.premultiply(turn);
  };
  /** turns a node about the joint ahead of it; leaves that turn in `pivot` and `turn` */
  const tilt = (part: Part, angle: number, spacing: number): void => {
    pivot.set(0, 0, spacing / 2).applyQuaternion(part.orientation).add(part.position);
    turn.setFromAxisAngle(side.set(1, 0, 0).applyQuaternion(part.orientation), angle);
    swing(part);
  };

  const start: Part = { position: new Vector3(), orientation: new Quaternion() };
  const solve = (parts: readonly Part[], up: Vector3, dt: number): void => {
    let needed = 0;
    parts.forEach((part, i) => {
      const { size, spacing } = body[i]!;
      // a rigid node swings down with the nose of the head, the further behind the more
      const drop = isRigid[i] ? part.position.distanceTo(parts[0]!.position) * REAR_DROP : 0;
      // the lead node has no joint ahead: it can only be lifted
      if (i > 0) {
        // the wanted angle is found from the untilted pose, so a resting creature keeps still
        start.position.copy(part.position);
        start.orientation.copy(part.orientation);
        let wanted = 0;
        for (let pass = 0; pass < TILT_PASSES && wanted < MAX_TILT; pass++) {
          const depth = depthOf(part, size, up, drop);
          if (depth <= 0) break;
          forward.set(0, 0, 1).applyQuaternion(part.orientation);
          pivot.copy(forward).multiplyScalar(spacing / 2).add(part.position);
          const arm = pivot.sub(lowest).dot(forward);
          if (arm <= 0) break;
          const more = Math.min(MAX_TILT - wanted, Math.asin(Math.min(1, depth / arm)));
          tilt(part, more, spacing);
          wanted += more;
        }
        tilts[i] = Math.max(wanted, tilts[i]! - TILT_RELEASE * dt);
        part.position.copy(start.position);
        part.orientation.copy(start.orientation);
        if (tilts[i]! > 0) {
          tilt(part, tilts[i]!, spacing);
          // what is stiffly joined behind comes along, or a long rear would fall apart
          for (let j = i + 1; j < parts.length && isRigid[j]; j++) swing(parts[j]!);
        }
      }
      needed = Math.max(needed, depthOf(part, size, up, drop));
    });
    lift = Math.max(needed, lift - LIFT_RELEASE * scale * dt);
    for (const { position } of parts) position.addScaledVector(up, lift);
  };

  const axis = new Vector3();
  const along = new Vector3();
  /** bends an appendage upward, joint by joint from its root, until no joint sinks */
  const solveChain = (points: readonly Vector3[], radii: readonly number[], up: Vector3): void => {
    for (let i = 1; i < points.length; i++) {
      const root = points[i - 1]!;
      const radius = radii[i]!;
      lowest.copy(points[i]!).addScaledVector(up, -radius);
      // a long thin segment can sink far deeper than it is thick
      const depth = depthAt(lowest, up, Math.max(2 * radius, points[i]!.distanceTo(root)));
      if (depth <= 0) continue;
      along.subVectors(points[i]!, root);
      axis.crossVectors(along, up);
      if (axis.lengthSq() < 1e-8) continue;
      const length = along.length();
      const rise = along.dot(up) / length;
      const angle = Math.asin(Math.min(1, rise + depth / length)) - Math.asin(MathUtils.clamp(rise, -1, 1));
      turn.setFromAxisAngle(axis.normalize(), angle);
      for (let j = i; j < points.length; j++) points[j]!.sub(root).applyQuaternion(turn).add(root);
    }
  };

  return { solve, solveChain };
}
