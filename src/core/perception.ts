import { Vector3 } from 'three';
import type { Surface } from './surface';

/** a foot this close to a surface touches it */
const TOUCH = 0.05;
/** seconds of movement the look ahead covers */
const AHEAD_TIME = 0.35;
/** shortest look ahead, in stance heights */
const AHEAD_MIN = 3;
/** ground samples along the look ahead: fixes its ray count */
const AHEAD_SAMPLES = 8;
/** surfaces steeper than this against `up` (cosine) block the way */
const WALL_UP = 0.7;
/** ground this far below the standing level counts as missing, in stance heights */
const DROP = 2;
/** how far up or down the ground may be before it counts as a step, in stance heights */
const STEP = 0.4;
/** path pieces checked for an impact: fixes its ray count */
const IMPACT_SEGMENTS = 16;

export type ObstructionKind = 'step' | 'wall' | 'drop' | 'gap';

export interface Obstruction {
  kind: ObstructionKind;
  /** along the movement */
  distance: number;
  point: Vector3;
}

export interface Impact {
  point: Vector3;
  normal: Vector3;
  /** seconds from now */
  time: number;
}

export interface BodySense {
  /** to the closest surface; 0 inside a collider, Infinity without any */
  distance: number;
}

/** Questions a creature asks about its surroundings, on top of the surface queries. */
export function createPerception(surface: Surface, scale = 1) {
  const a = new Vector3();
  const b = new Vector3();
  const point = new Vector3();
  const normal = new Vector3();

  const isTouching = (foot: Vector3): boolean => surface.distanceTo(foot) <= TOUCH * scale;

  /**
   * The first obstruction on the way from `body` along `direction` (a unit vector in the surface plane), for a creature
   * standing `height` above its ground; null if the way is clear.
   */
  const lookAhead = (
    body: Vector3,
    up: Vector3,
    direction: Vector3,
    speed: number,
    height: number,
  ): Obstruction | null => {
    const length = Math.max(height * AHEAD_MIN, speed * AHEAD_TIME);
    let reach = length;
    let wall: Obstruction | null = null;
    if (surface.cast(body, a.copy(body).addScaledVector(direction, length), point, normal)) {
      reach = point.distanceTo(body);
      if (normal.dot(up) < WALL_UP) wall = { kind: 'wall', distance: reach, point: point.clone() };
    }
    let missing: Obstruction | null = null;
    for (let i = 1; i <= AHEAD_SAMPLES; i++) {
      const distance = (length * i) / AHEAD_SAMPLES;
      if (distance >= reach) break;
      a.copy(body).addScaledVector(direction, distance);
      b.copy(a).addScaledVector(up, -height * (1 + DROP));
      const isGround = surface.cast(a, b, point, normal);
      if (!isGround) {
        missing ??= { kind: 'drop', distance, point: a.addScaledVector(up, -height).clone() };
        continue;
      }
      // ground again behind a hole: it can be crossed
      if (missing) return { ...missing, kind: 'gap' };
      const rise = height - point.distanceTo(a);
      if (Math.abs(rise) > height * STEP) return { kind: 'step', distance, point: point.clone() };
    }
    return missing ?? wall;
  };

  /**
   * First surface along a path within `duration` seconds. `pointAt` gives the body position that many seconds from
   * now; `towards`, if given, is checked from the end of the path, for surfaces the body stops short of.
   */
  const predictImpact = (
    pointAt: (time: number, out: Vector3) => Vector3,
    duration: number,
    towards?: Vector3,
  ): Impact | null => {
    const from = pointAt(0, new Vector3());
    const to = new Vector3();
    for (let i = 1; i <= IMPACT_SEGMENTS; i++) {
      pointAt((duration * i) / IMPACT_SEGMENTS, to);
      if (surface.cast(from, to, point, normal)) {
        const share = point.distanceTo(from) / from.distanceTo(to);
        return { point: point.clone(), normal: normal.clone(), time: (duration * (i - 1 + share)) / IMPACT_SEGMENTS };
      }
      from.copy(to);
    }
    if (towards && surface.cast(from, towards, point, normal)) {
      return { point: point.clone(), normal: normal.clone(), time: duration };
    }
    return null;
  };

  return { isTouching, lookAhead, predictImpact };
}
