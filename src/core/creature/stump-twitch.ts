import { Quaternion, Vector3 } from 'three';
import type { Leg } from './legs';
import { RADIANS } from '../math';

/** twitching of a stump: radians at rest and added by a fresh cut, how fast the cut calms down, and beats per second */
const TWITCH = { rest: 0.05, fresh: 0.45, calm: 1.2, rate: 7 };

const turn = new Quaternion();
const axis = new Vector3();

/**
 * A stump goes through the motions of the whole leg and jerks up and down on top, wildly right after the cut. `age` is
 * the seconds simulated; the joint points of the leg are turned in place, in body space.
 */
export function twitchStump({ chain: { side, heading, mount }, cutAt, state: { points } }: Leg, age: number): void {
  const theta = side * (heading * RADIANS);
  const amount = TWITCH.rest + TWITCH.fresh * Math.exp(-(age - cutAt) * TWITCH.calm);
  const beat = Math.sin(2 * Math.PI * TWITCH.rate * age + theta * 5) * Math.sin(age * 3.1 + theta * 2);
  turn.setFromAxisAngle(axis.set(Math.cos(theta), 0, -Math.sin(theta)), amount * beat);
  for (const point of points.slice(1)) point.sub(mount).applyQuaternion(turn).add(mount);
}
