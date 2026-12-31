/**
 * The legs of a body off the ground, two or four: rising they stretch from the push and hang toward their places;
 * coming down the limbs that land first reach for where it lands, and the others draw up under it.
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';

/** coming down: how far ahead the reaching paws and the drawn up ones are, in legs */
const REACH_AHEAD = 0.4;
const DRAWN_AHEAD = 0.35;
/** how far under the body the drawn up paws hang, in body heights */
const DRAWN_DOWN = 0.7;

export interface AirLegs {
  footwork: ReturnType<typeof createFootwork>;
  surface: Surface;
  /** of its hips and shoulders over the ground, standing */
  height: number;
}

export interface AirTick {
  girdleOf(isFront: boolean): Girdle;
  /** how fast the body travels */
  carry: Vector3;
  isComingDown: boolean;
  /** seconds in which the paws are to be where they go */
  left: number;
  /** it left by its own push: a planted paw stays until its leg is stretched */
  isPushed: boolean;
  /** on its hind legs alone: the leg that goes ahead, null for both alike; undefined on all fours */
  lead?: number | null | undefined;
  /** how far through its flight it is, 0..1 */
  phase: number;
}

/**
 * Reared up, the way of a paw through the flight: [phase, ahead of its place in legs, under its hip in body heights].
 * In stride the leading knee drives up and the leg then reaches ahead to land, while the one it left by stays behind,
 * folds its heel up and comes through; standing both are drawn up together and stretched again.
 */
const LEADING = [[0, 0.1, 0.95], [0.4, 0.28, 0.55], [0.75, 0.42, 0.8], [1, 0.25, 1]] as const;
const TRAILING = [[0, -0.3, 1], [0.35, -0.38, 0.62], [0.7, -0.08, 0.52], [1, -0.1, 0.8]] as const;
const TOGETHER = [[0, 0, 1], [0.5, 0.12, 0.6], [1, 0.08, 1]] as const;
/** a paw keeps after its moving way within this, seconds */
const FOLLOW = 0.09;

export function createAirLegs({ footwork, surface, height }: AirLegs) {
  const goal = new Vector3();
  const side = new Vector3();
  const joint = new Vector3();
  /** with no forelimbs, the legs are what it lands on */
  const hasForelimbs = footwork.feet.some((foot) => foot.definition.isFront);

  return (dt: number, { girdleOf, carry, isComingDown, left, isPushed, lead, phase }: AirTick): void => {
    footwork.feet.forEach((foot, i) => {
      const { isFront, rest, length, mount } = foot.definition;
      const isUpright = lead !== undefined;
      // reared up the forelegs are arms, carried by the posture
      if (isUpright && isFront) return;
      const girdle = girdleOf(isFront);
      side.crossVectors(girdle.up, girdle.forward);
      if (!foot.isSwinging && isPushed) {
        joint.copy(girdle.point).addScaledVector(side, mount.x).addScaledVector(girdle.up, mount.y).addScaledVector(girdle.forward, mount.z);
        if (joint.distanceTo(foot.point) <= length) return;
      }
      let reaches = isComingDown && (isFront || !hasForelimbs);
      let ahead = !isComingDown ? rest.z : reaches ? mount.z + length * REACH_AHEAD : rest.z + length * DRAWN_AHEAD;
      let down = !isComingDown ? height - rest.height : height * (reaches ? 1 : DRAWN_DOWN);
      if (isUpright) {
        const way = lead === null ? TOGETHER : i === lead ? LEADING : TRAILING;
        const next = Math.max(1, way.findIndex(([at]) => at >= phase));
        const [from, to] = [way[next - 1]!, way[next]!];
        const share = MathUtils.smoothstep(phase, from[0], to[0]);
        ahead = rest.z + length * MathUtils.lerp(from[1], to[1], share);
        down = height * MathUtils.lerp(from[2], to[2], share);
        reaches = to[2] === 1 && to[0] === 1;
      }
      goal.copy(girdle.point).addScaledVector(side, rest.x).addScaledVector(girdle.forward, ahead).addScaledVector(girdle.up, -down);
      const ground = isComingDown ? surface.groundBelow(goal, height, height * 2) : null;
      if (ground !== null) goal.y = Math.max(goal.y, ground + rest.height);
      footwork.float(dt, i, goal, carry, isUpright ? Math.min(left, FOLLOW) : left, ground === null ? null : ground + rest.height);
    });
  };
}
