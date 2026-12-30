/** What lies ahead of one that walks: whether it can walk on, and how the ground slopes. */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { UprightState } from './upright-state';
import { DROP } from './upright-shared';
import { RADIANS, WORLD_UP } from '../math';

/** how far before what it cannot walk it stops, and the spacing of the looks, meters */
const AHEAD = 0.5;
const SAMPLE = 0.15;
/** how high above the ground it looks for ground ahead, and for what its head would hit, meters */
const LOOK_FROM = 1.2;
const HEAD = 1.6;
/** half the distance over which the slope under it is measured, meters */
const SPAN = 0.3;
/** where it looks how steep the ground is that it bends over for, meters ahead */
const STOOP_LOOKS = [0, 0.3, 0.6];

export function createAhead(surface: Surface, state: UprightState) {
  const motion = HUMANOID_MOTION;
  const { position, forward } = state;
  const from = new Vector3();
  const to = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  /** whether a rise too high to step onto, a slope too steep or something at head height lies ahead */
  const isBlocked = (way: Vector3 = forward): boolean => {
    // far enough to stop in
    const far = state.speed ** 2 / (2 * motion.run.brake) + AHEAD;
    // ducked it looks lower, and gets under what is higher than that
    from.copy(position).addScaledVector(WORLD_UP, MathUtils.lerp(HEAD, motion.duck.head, state.duck));
    if (surface.cast(from, to.copy(from).addScaledVector(way, far), hit)) return true;
    let level = position.y;
    let steep = 0;
    for (let ahead = SAMPLE; ahead <= far; ahead += SAMPLE) {
      // a face higher than a step, however high and thin: the look from above would start inside it
      from.copy(position).addScaledVector(way, ahead - SAMPLE).setY(level + motion.stepOver);
      if (surface.cast(from, to.copy(from).addScaledVector(way, SAMPLE), hit)) return true;
      from.copy(position).addScaledVector(way, ahead).setY(level + LOOK_FROM);
      // a deep drop it walks off, and falls
      if (!surface.cast(from, to.copy(from).setY(level - DROP), hit, normal)) return false;
      if (hit.y - level > motion.stepOver) return true;
      // one steep spot is the side of something low; two in a row are a slope
      steep = normal.y < Math.cos(motion.steepest * RADIANS) && hit.y > level + 0.02 ? steep + 1 : 0;
      if (steep > 1) return true;
      level = hit.y;
    }
    return false;
  };

  /** of the ground along the way, radians, positive uphill */
  const measureSlope = (): number => {
    const [near, far] = [-SPAN, SPAN].map((ahead) =>
      surface.groundBelow(from.copy(position).addScaledVector(forward, ahead), motion.stepOver * 2, DROP));
    return near == null || far == null ? 0 : Math.atan2(far - near, 2 * SPAN);
  };

  /** whether something is over it that it would rise into, over the hips or the head bent ahead */
  const isCovered = (): boolean => [0, 0.35].some((ahead) => {
    from.copy(position).addScaledVector(forward, ahead).addScaledVector(WORLD_UP, motion.duck.head - 0.1);
    return surface.cast(from, to.copy(from).setY(position.y + motion.duck.upright), hit);
  });

  /**
   * How steep the slope under and just ahead of it is, radians, going up. Only ground that stays sloped from one look to
   * the next counts: neither the flat treads of a stair nor the round of a log it steps over.
   */
  const measureSteepness = (): number => {
    let steepest = 0;
    let before = 0;
    let level = position.y;
    for (const [i, ahead] of STOOP_LOOKS.entries()) {
      from.copy(position).addScaledVector(forward, ahead).setY(level + motion.stepOver);
      if (!surface.cast(from, to.copy(from).setY(level - motion.stepOver), hit, normal) || hit.y < level - 0.02) break;
      const here = Math.acos(Math.min(1, normal.y));
      if (i > 0) steepest = Math.max(steepest, Math.min(before, here));
      before = here;
      level = hit.y;
    }
    return steepest;
  };

  return { isBlocked, isCovered, measureSlope, measureSteepness };
}
