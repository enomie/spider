/**
 * A small animal on the movement made for big ones: it moves in a world blown up `1 / scale` times, where its legs are
 * as long as a big animal's, and everything it shows is scaled back. The movement's own lengths stay as they are.
 */
import type { GaitStyle } from '../../shared/skeleton/gait-style';
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import type { MoveInput } from '../move-input';
import { createLocomotion, type LocomotionOptions } from './locomotion';
import type { SegmentPose } from '../../shared/skeleton/segment-types';

const times = ({ x, y, z }: { x: number; y: number; z: number }, factor: number) => ({ x: x * factor, y: y * factor, z: z * factor });

/** what narrows a query down, in the order the world takes it */
type QueryFilter = [
  flags?: RAPIER.QueryFilterFlags,
  groups?: number,
  collider?: RAPIER.Collider,
  body?: RAPIER.RigidBody,
  isGround?: (collider: RAPIER.Collider) => boolean,
];

/** the two queries of a world the movement asks, answered in magnified units */
function magnify(rapier: typeof RAPIER, world: RAPIER.World, scale: number): RAPIER.World {
  return {
    castRayAndGetNormal(ray: RAPIER.Ray, length: number, isSolid: boolean, ...[flags, groups, collider, body, isGround]: QueryFilter) {
      const hit = world.castRayAndGetNormal(new rapier.Ray(times(ray.origin, scale), ray.dir), length * scale, isSolid, flags, groups, collider, body, isGround);
      return hit && { timeOfImpact: hit.timeOfImpact / scale, normal: hit.normal };
    },
    projectPoint(point: RAPIER.Vector, isSolid: boolean, ...[flags, groups, collider, body, isGround]: QueryFilter) {
      const hit = world.projectPoint(times(point, scale), isSolid, flags, groups, collider, body, isGround);
      return hit && { point: times(hit.point, 1 / scale), isInside: hit.isInside };
    },
  } as unknown as RAPIER.World;
}

/** `definition` and `animal` are given magnified, `position`, `drawn` and everything returned in the world's own units */
export function createMagnified({ rapier, world, position = new Vector3(), ...options }: LocomotionOptions, scale: number, drawn: LocomotionOptions['segments']) {
  const inner = createLocomotion({ ...options, rapier, world: magnify(rapier, world, scale), position: position.clone().divideScalar(scale) });
  const center = new Vector3();
  const spot = new Vector3();
  const trunk = new Vector3();
  const looked = new Vector3();
  const small = (pose: SegmentPose): SegmentPose => ({
    start: pose.start.multiplyScalar(scale),
    end: pose.end.multiplyScalar(scale),
    orientation: pose.orientation,
  });

  return {
    segments: drawn,
    paws: inner.paws,
    get center(): Vector3 {
      return center.copy(inner.center).multiplyScalar(scale);
    },
    up: inner.up,
    get position(): Vector3 {
      return trunk.copy(inner.position).multiplyScalar(scale);
    },
    get heading() {
      return inner.heading;
    },
    get isAirborne() {
      return inner.isAirborne;
    },
    pose: (posed?: Parameters<typeof inner.pose>[0]) => inner.pose(posed).map(small),
    update: (dt: number, input: MoveInput) => inner.update(dt, input),
    look: (point: Vector3 | null) => inner.look(point && looked.copy(point).divideScalar(scale)),
    toggleDuck: () => inner.toggleDuck(),
    setGaitStyle: (style: GaitStyle) => inner.setGaitStyle(style),
    setUpright: (isAllowed: boolean) => inner.setUpright(isAllowed),
    toggleUpright: () => inner.toggleUpright(),
    get upright() {
      return inner.upright;
    },
    get headroom() {
      return { low: inner.headroom.low * scale, high: inner.headroom.high * scale };
    },
    charge: () => inner.charge(),
    cancelCharge: () => inner.cancelCharge(),
    letGo: () => inner.letGo(),
    canJump: (point: Vector3, normal: Vector3) => inner.canJump(spot.copy(point).divideScalar(scale), normal),
    release(point?: Vector3 | null, normal?: Vector3): void {
      inner.release(point && spot.copy(point).divideScalar(scale), normal);
    },
    takeImpact: () => inner.takeImpact(),
    takeOver: (stood: readonly SegmentPose[]) =>
      inner.takeOver(stood.map(({ start, end, orientation }) => ({ start: start.clone().divideScalar(scale), end: end.clone().divideScalar(scale), orientation }))),
    shift: (x: number, z: number) => inner.shift(x / scale, z / scale),
    setBackMotion: (amount: number) => inner.setBackMotion(amount),
    setRunSpeed: (value: number) => inner.setRunSpeed(value),
  };
}
