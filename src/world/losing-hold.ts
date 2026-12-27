import { Line3, Vector3 } from 'three';
import type { Creature } from '../core';
import type { Capsule } from '../plants/core';

/** how far from the wood a foot still counts as holding it, in stance heights */
const REACH = 0.25;

/**
 * Whether most of the feet the creature stands on are on this wood, so that it goes down with it. Asked right after the
 * wood broke off, while the creature still senses what it held.
 */
export function isHeldBy({ definition, mode, perception }: Creature, wood: readonly Capsule[]): boolean {
  if (mode !== 'attached') return false;
  const line = new Line3();
  const nearest = new Vector3();
  const reach = definition.stanceHeight * REACH;
  const touching = perception.feet.filter((foot) => foot.isTouching);
  const onWood = touching.filter(({ point }) =>
    wood.some(({ from, to, radius }) => {
      line.set(from, to).closestPointToPoint(point, true, nearest);
      return nearest.distanceTo(point) <= radius + reach;
    }),
  );
  return onWood.length * 2 > touching.length;
}
