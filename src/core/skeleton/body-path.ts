/**
 * The way the body takes over any surface. The shoulders lead along it at a fixed height, turning up early before a
 * wall and wrapping around outer edges; the hips follow their trail at a fixed distance.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Surface } from '../surface';

/** longest step taken at once, meters */
const STEP = 0.02;
/** spots under the shoulders that tell about the ground, meters ahead and to the left */
const PROBES = [[0, 0], [0.18, 0], [-0.18, 0], [0, 0.14], [0, -0.14]] as const;
/** how far below the path height a probe still finds ground */
const PROBE_DEPTH = 0.35;
/** an obstacle faces the way ahead if its normal points against it at least this much (cosine) */
const FACING = 0.35;
/** closest the path gets to any surface, as a share of its height */
const NEAREST = 0.6;
/** share of it that is left ducked */
const DUCKED = 0.25;
/** half the least width of what it climbs, meters */
const HALF_WIDTH = 0.2;
/** on level ground, a surface under the shoulders leaning further than this (cosine) does not tilt them */
const GENTLE = 0.8;
/** radius of the turn around an outer edge */
const EDGE_ROUNDING = 0.25;
/** the way of the hips is read over this share of the body: one short piece of the trail may point anywhere */
const WAY_SPAN = 0.3;
/** samples of the trail kept */
const TRAIL = 200;

/** where shoulders or hips are: a point over the surface, away from it, and the way ahead along it */
export interface Girdle {
  point: Vector3;
  up: Vector3;
  forward: Vector3;
}

export const createGirdle = (): Girdle => ({ point: new Vector3(), up: new Vector3(0, 1, 0), forward: new Vector3(0, 0, 1) });

export interface BodyPathOptions {
  surface: Surface;
  /** of the path over the surface */
  height: number;
  /** straight distance from the shoulders to the hips */
  length: number;
  rounding: number;
  stepOver: number;
}

export function createBodyPath({ surface, height: standing, length, rounding, stepOver }: BodyPathOptions) {
  /** the height it is carried at now */
  let height = standing;
  const front = createGirdle();
  const rear = createGirdle();
  /** newest first */
  const trail: { point: Vector3; up: Vector3 }[] = [];
  /** every turn of the surface under the shoulders, so a held direction stays the same way */
  const tilt = new Quaternion();

  const closest = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  const from = new Vector3();
  const to = new Vector3();
  const side = new Vector3();
  const before = new Vector3();
  const turn = new Quaternion();
  const whole = new Quaternion();

  /** distance to the nearest surface, the direction away from it into `normal`; infinite inside or without any */
  const away = (point: Vector3): number => surface.awayFrom(point, normal) ?? Infinity;

  /** turns the frame of the shoulders toward `target`, by `most` radians at most */
  const lean = (target: Vector3, most: number): void => {
    const angle = front.up.angleTo(target);
    if (angle < 1e-4) return;
    // straight back on itself there is no shortest way: over the nose
    if (angle > Math.PI - 1e-3) turn.setFromAxisAngle(side.crossVectors(front.up, front.forward).normalize(), Math.min(most, angle));
    else turn.slerpQuaternions(whole.identity(), turn.setFromUnitVectors(front.up, target).clone(), Math.min(1, most / angle));
    front.up.applyQuaternion(turn).normalize();
    front.forward.applyQuaternion(turn);
    front.forward.addScaledVector(front.up, -front.forward.dot(front.up)).normalize();
    tilt.premultiply(turn);
  };

  const edge = new Vector3();
  const reach = new Vector3();
  const beside = new Vector3();
  /** over the path, no wall is looked for higher: what is above it, it gets under */
  let ceiling = Infinity;
  /** whether the obstacle found last is wide enough to climb */
  let isBroad = false;

  /** the obstacle ahead that is too high to step over: its normal into `out`, its distance from the path returned */
  const obstacle = (out: Vector3, range = height + rounding): number => {
    let nearest = Infinity;
    isBroad = false;
    for (const rise of [stepOver - height, 0, 0.2]) {
      from.copy(front.point).addScaledVector(front.up, Math.min(rise, ceiling - height));
      to.copy(from).addScaledVector(front.forward, range);
      if (!surface.cast(from, to, hit, normal)) continue;
      if (normal.dot(front.forward) > -FACING || normal.dot(front.up) > 0.64) continue;
      const distance = before.subVectors(front.point, hit).dot(normal);
      isBroad = isBroad || [-HALF_WIDTH, HALF_WIDTH].every((aside) => {
        side.crossVectors(front.up, front.forward).multiplyScalar(aside);
        return surface.cast(edge.copy(from).add(side), reach.copy(to).addScaledVector(front.forward, 0.3).add(side), beside);
      });
      if (distance < nearest) {
        nearest = distance;
        out.copy(normal);
      }
    }
    return nearest;
  };

  const wall = new Vector3();
  const ground = new Vector3();
  const left = new Vector3();

  const advance = (distance: number): void => {
    const toWall = obstacle(wall);
    // a thin post is nothing to climb: it stops in front of it
    if (toWall < height + rounding && !isBroad && front.up.y > 0.9) return;
    if (toWall < height + rounding) {
      lean(wall, distance / rounding);
      front.point.addScaledVector(front.forward, distance);
      if (toWall < height) front.point.addScaledVector(wall, Math.min(distance, height - toWall));
    } else {
      front.point.addScaledVector(front.forward, distance);
      ground.set(0, 0, 0);
      left.crossVectors(front.up, front.forward);
      let found = 0;
      let depth = 0;
      let isAheadFound = false;
      for (const [i, [ahead, aside]] of PROBES.entries()) {
        from.copy(front.point).addScaledVector(front.forward, ahead).addScaledVector(left, aside);
        to.copy(from).addScaledVector(front.up, -height - PROBE_DEPTH);
        if (!surface.cast(from, to, hit, normal)) continue;
        // the side of something low is not the ground turning
        ground.add(front.up.y > 0.9 && normal.y < GENTLE ? front.up : normal);
        depth += from.distanceTo(hit);
        found++;
        if (i === 1) isAheadFound = true;
      }
      if (isAheadFound && found > 1) {
        lean(ground.normalize(), distance / rounding);
        // at half pace: as fast as the body goes, it would cancel the way ahead where a wall takes over
        front.point.addScaledVector(front.up, MathUtils.clamp(height - depth / found, -distance / 2, distance / 2));
      } else {
        // past an outer edge: around it, at the same height
        const gap = away(front.point);
        if (gap < height * 2) {
          closest.copy(front.point).addScaledVector(normal, -gap);
          lean(ground.copy(normal), distance / EDGE_ROUNDING);
          to.copy(closest).addScaledVector(ground, height);
          front.point.add(to.sub(front.point).clampLength(0, distance));
        }
      }
    }
    const gap = away(front.point);
    // ducked, something over it comes closer
    const nearest = height * NEAREST * (ceiling < Infinity ? DUCKED : 1);
    if (gap < nearest) front.point.addScaledVector(normal, nearest - gap);
  };

  const remember = (): void => {
    if (trail[0] && trail[0].point.distanceTo(front.point) < STEP / 2) return;
    const sample = trail.length >= TRAIL ? trail.pop()! : { point: new Vector3(), up: new Vector3() };
    sample.point.copy(front.point);
    sample.up.copy(front.up);
    trail.unshift(sample);
  };

  /** the way of the trail where the hips are */
  const tangent = new Vector3();
  /** lays the hips on the trail, `length` behind the shoulders */
  const follow = (): void => {
    let previous: { point: Vector3; up: Vector3 } = front;
    /** on the trail a span ahead of the hips */
    let ahead: { point: Vector3; up: Vector3 } = front;
    for (const sample of trail) {
      const far = front.point.distanceTo(sample.point);
      if (far >= length) {
        const near = front.point.distanceTo(previous.point);
        const share = MathUtils.clamp((length - near) / Math.max(1e-6, far - near), 0, 1);
        rear.point.lerpVectors(previous.point, sample.point, share);
        rear.up.lerpVectors(previous.up, sample.up, share).normalize();
        tangent.subVectors(ahead.point, rear.point);
        break;
      }
      if (far < length * (1 - WAY_SPAN)) ahead = sample;
      previous = sample;
    }
    // the trail is a curve: the hips keep their distance along the straight line
    rear.point.sub(front.point).setLength(length).add(front.point);
    rear.forward.copy(tangent.lengthSq() > 1e-8 ? tangent : front.forward);
    rear.forward.addScaledVector(rear.up, -rear.forward.dot(rear.up));
    if (rear.forward.lengthSq() < 1e-8) rear.forward.copy(front.forward);
    rear.forward.normalize();
  };

  /** the hips as they were before the last move */
  const held = new Vector3();
  const heldUp = new Vector3();

  /** sets the body down straight, shoulders at `point` */
  const reset = (point: Vector3, up: Vector3, forward: Vector3): void => {
    front.point.copy(point);
    front.up.copy(up).normalize();
    front.forward.copy(forward).addScaledVector(front.up, -forward.dot(front.up)).normalize();
    trail.length = 0;
    for (let back = 0; back <= length + 0.1; back += STEP) {
      trail.push({ point: front.point.clone().addScaledVector(front.forward, -back), up: front.up.clone() });
    }
    follow();
    rear.forward.copy(front.forward);
  };

  /** sets a point at its height over the ground under it; false with none there */
  const settle = (point: Vector3, up: Vector3): boolean => {
    if (!surface.cast(from.copy(point).addScaledVector(up, height), to.copy(point).addScaledVector(up, -height * 2), hit)) return false;
    point.copy(hit).addScaledVector(up, height);
    return true;
  };
  /** lays the trail straight from the shoulders to where the hips are, and on behind them */
  const straighten = (): void => {
    side.subVectors(rear.point, front.point).normalize();
    trail.length = 0;
    for (let far = 0; far <= length + 0.1; far += STEP) trail.push({ point: front.point.clone().addScaledVector(side, far), up: front.up.clone() });
    rear.forward.copy(side).negate().addScaledVector(rear.up, side.dot(rear.up)).normalize();
  };

  return {
    front: front as Readonly<Girdle>,
    rear: rear as Readonly<Girdle>,
    tilt,
    reset,
    /** something too high to step over is within `range` meters ahead */
    isWallAhead: (range: number): boolean => obstacle(wall, range) < range,
    setHeight(value: number): void {
      height = value;
    },
    setCeiling(value: number): void {
      ceiling = value;
    },
    /**
     * Takes the whole body `distance` along the level `way` on a floor, turned as it is; false with nothing to step
     * onto, or something in the way.
     */
    slide(way: Vector3, distance: number): boolean {
      held.copy(front.point).addScaledVector(way, distance);
      const behind = rear.point.clone().addScaledVector(way, distance);
      if (!settle(held, front.up) || !settle(behind, rear.up)) return false;
      // what is higher than a step gets over, or hangs where the body is, stops it
      const isBlocked = [front, rear].some(({ point, up }) => [stepOver - height, 0].some((rise) => {
        from.copy(point).addScaledVector(up, rise);
        return surface.cast(from, to.copy(from).addScaledVector(way, distance + height * NEAREST), hit);
      }));
      if (isBlocked) return false;
      front.point.copy(held);
      rear.point.copy(behind).sub(front.point).setLength(length).add(front.point);
      straighten();
      return true;
    },
    /**
     * Turns the whole body on the spot, on a floor: about its middle, or `toHips` of the way from there to the point
     * `ahead` meters before its hips.
     */
    pivot(angle: number, toHips = 0, ahead = 0): void {
      held.lerpVectors(front.point, rear.point, (1 + toHips) / 2).addScaledVector(front.forward, ahead * toHips);
      for (const girdle of [front, rear]) girdle.point.sub(held).applyAxisAngle(front.up, angle).add(held);
      front.forward.applyAxisAngle(front.up, angle);
      straighten();
    },
    /** turns the way ahead, radians, positive to the left */
    turn(angle: number): void {
      front.forward.applyAxisAngle(front.up, angle);
    },
    /** moves the shoulders `distance` along the surfaces */
    move(distance: number): void {
      held.copy(rear.point);
      heldUp.copy(rear.up);
      for (let rest = distance; rest > 1e-6; rest -= STEP) {
        advance(Math.min(STEP, rest));
        remember();
      }
      follow();
      // where the trail has a corner the spot on it leaps: the hips go there, but no more than twice as fast as the body
      rear.point.sub(held).clampLength(0, 2 * distance + 1e-4).add(held);
      const turned = heldUp.angleTo(rear.up);
      const most = (2 * distance) / rounding + 1e-3;
      if (turned > most) rear.up.lerpVectors(heldUp, rear.up, most / turned).normalize();
    },
    /** whether there is still something under the shoulders or the hips */
    isSupported(): boolean {
      return [front, rear].some(({ point, up }) => {
        if (surface.cast(point, to.copy(point).addScaledVector(up, -height * 1.4), hit)) return true;
        return away(point) < height * 1.15;
      });
    },
    shift(x: number, z: number): void {
      for (const { point } of [front, rear, ...trail]) {
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
