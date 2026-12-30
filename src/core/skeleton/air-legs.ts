/**
 * The legs of a body off the ground, two or four: rising they stretch from the push and hang toward their places;
 * coming down the limbs that land first reach for where it lands, and the others draw up under it.
 */
import { Vector3 } from 'three';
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
}

export function createAirLegs({ footwork, surface, height }: AirLegs) {
  const goal = new Vector3();
  const side = new Vector3();
  const joint = new Vector3();
  /** with no forelimbs, the legs are what it lands on */
  const hasForelimbs = footwork.feet.some((foot) => foot.definition.isFront);

  return (dt: number, { girdleOf, carry, isComingDown, left, isPushed }: AirTick): void => {
    footwork.feet.forEach((foot, i) => {
      const { isFront, rest, length, mount } = foot.definition;
      const girdle = girdleOf(isFront);
      side.crossVectors(girdle.up, girdle.forward);
      if (!foot.isSwinging && isPushed) {
        joint.copy(girdle.point).addScaledVector(side, mount.x).addScaledVector(girdle.up, mount.y).addScaledVector(girdle.forward, mount.z);
        if (joint.distanceTo(foot.point) <= length) return;
      }
      const reaches = isComingDown && (isFront || !hasForelimbs);
      const ahead = !isComingDown ? rest.z : reaches ? mount.z + length * REACH_AHEAD : rest.z + length * DRAWN_AHEAD;
      const down = !isComingDown ? height - rest.height : height * (reaches ? 1 : DRAWN_DOWN);
      goal.copy(girdle.point).addScaledVector(side, rest.x).addScaledVector(girdle.forward, ahead).addScaledVector(girdle.up, -down);
      const ground = isComingDown ? surface.groundBelow(goal, height, height * 2) : null;
      if (ground !== null) goal.y = Math.max(goal.y, ground + rest.height);
      footwork.float(dt, i, goal, carry, left, ground === null ? null : ground + rest.height);
    });
  };
}
