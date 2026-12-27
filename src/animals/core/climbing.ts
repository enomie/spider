/** Climbing a trunk: finding wood to grip, the pose against it and the bounds up it. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { TIGER_CLIMB } from '../shared/tiger-climb';
import type { JumpingPaw, Sight } from './jumping';

const UP = new Vector3(0, 1, 0);

export interface Trunk {
  /** middle of the wood, at the height asked about */
  axis: Vector3;
  /** level, from the axis toward the side the tiger is on */
  out: Vector3;
  radius: number;
}

export interface Climb {
  trunk: Trunk;
  /** height of the hips */
  height: number;
  /** 0..1 of a bound */
  cycle: number;
  /** where each paw left the bark while it swings */
  lifted: Vector3[];
}

/** the trunk at a surface point facing `normal`, or null where there is nothing to grip */
export function findTrunk(sight: Sight, point: Vector3, normal: Vector3): Trunk | null {
  const { radius: [least, most], lean } = TIGER_CLIMB;
  if (Math.abs(normal.y) > lean) return null;
  const out = normal.clone().setY(0).normalize();
  const front = new Vector3();
  const back = new Vector3();
  const facing = new Vector3();
  const before = point.clone().addScaledVector(out, 0.8);
  if (!sight.cast(before, point.clone().addScaledVector(out, -0.8), front, facing)) return null;
  if (Math.abs(facing.y) > lean) return null;
  // a ray from the far side finds how thick it is
  const behind = front.clone().addScaledVector(out, -2 * most - 0.2);
  if (!sight.cast(behind, front, back)) return null;
  const radius = front.distanceTo(back) / 2;
  if (radius < least || radius > most) return null;
  return { axis: front.clone().addScaledVector(out, -radius), out, radius };
}

/** the same trunk at another height: it leans and tapers */
export function followTrunk(sight: Sight, trunk: Trunk, height: number): Trunk | null {
  const point = trunk.axis.clone().addScaledVector(trunk.out, trunk.radius).setY(height);
  return findTrunk(sight, point, trunk.out);
}

/** head up, belly to the wood */
export function clingOrientation({ out }: Trunk): Quaternion {
  const side = new Vector3().crossVectors(out, UP);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, out, UP));
}

export function clingPosition({ axis, out, radius }: Trunk, height: number): Vector3 {
  return axis.clone().addScaledVector(out, radius + TIGER_CLIMB.standoff).setY(height);
}

/** where a paw grips for hips at `height` */
export function holdOf(trunk: Trunk, paw: JumpingPaw, height: number): Vector3 {
  const { along, hug } = TIGER_CLIMB;
  const pair = paw.isFront ? 'front' : 'hind';
  const angle = Math.sign(paw.rest.x) * Math.min(hug.most, hug[pair] / trunk.radius);
  // the tiger's left (+x) is on the side `out` x up points away from
  const side = new Vector3().crossVectors(trunk.out, UP);
  return trunk.axis
    .clone()
    .addScaledVector(trunk.out, Math.cos(angle) * (trunk.radius + paw.rest.height))
    .addScaledVector(side, Math.sin(angle) * (trunk.radius + paw.rest.height))
    .setY(height + along[pair]);
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * One tick on the trunk: `way` is 1 up, -1 down and 0 holding on. Returns false where the wood gives no grip any more.
 */
export function updateClimb(climb: Climb, paws: readonly JumpingPaw[], sight: Sight, way: number, dt: number): boolean {
  const { up, down, slip, stride, swing } = TIGER_CLIMB;
  const before = climb.height;
  if (way > 0) {
    // surges as the hind legs push together
    const cycle = climb.cycle + (up * dt) / stride;
    const height = before + up * dt * (1 + 0.8 * Math.cos(2 * Math.PI * (climb.cycle - 0.5)));
    // no higher than the wood holds, a body length above
    if (followTrunk(sight, climb.trunk, height + TIGER_CLIMB.along.front + stride)) {
      climb.height = height;
      climb.cycle = cycle % 1;
    }
  } else {
    climb.height -= (way < 0 ? down : slip) * dt;
    // the next bound starts with the front paws, which have the longest way to go
    climb.cycle = swing.frontFrom - 0.01;
  }
  const trunk = followTrunk(sight, climb.trunk, climb.height + 0.5) ?? (way < 0 ? climb.trunk : null);
  if (!trunk) return false;
  climb.trunk = trunk;

  paws.forEach((paw, i) => {
    const from = paw.isFront ? swing.frontFrom : swing.hindFrom;
    const progress = (climb.cycle - from) / swing.share;
    if (way > 0 && progress >= 0 && progress < 1) {
      if (!paw.isSwinging) climb.lifted[i] = paw.point.clone();
      paw.isSwinging = true;
      paw.progress = progress;
      // lands ahead of its place, so the body passes it while it holds
      const hold = holdOf(trunk, paw, climb.height + stride * (1 - swing.share) * 0.5);
      paw.point.lerpVectors(climb.lifted[i]!, hold, smooth(progress));
      paw.point.addScaledVector(trunk.out, swing.clear * Math.sin(Math.PI * progress));
      return;
    }
    paw.isSwinging = false;
    paw.progress = 0;
    // claws scrape along while it slides
    if (way <= 0) paw.point.lerp(holdOf(trunk, paw, climb.height), 1 - Math.exp(-12 * dt));
  });
  return true;
}
