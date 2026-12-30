/**
 * Keeps knees and elbows out of the world, the same for every backboned animal: the leg swivels about the line from its
 * hip to its ankle, which moves neither of the two, as little as it takes to clear the joint.
 */
import { Vector3 } from 'three';
import type { createSurface } from '../surface';
import { RADIANS } from '../math';

/** furthest it swivels to either side, the steps it looks in and how often it then narrows down */
const MOST = 100 * RADIANS;
const STEP = 20 * RADIANS;
const NARROWING = 4;

export function createKneeClearance(surface: Pick<ReturnType<typeof createSurface>, 'distanceTo'>) {
  const axis = new Vector3();
  const arm = new Vector3();
  const upperMiddle = new Vector3();
  const lowerMiddle = new Vector3();
  const trial = new Vector3();
  /** turns `knee` where `radius` of it would reach into something */
  return (hip: Vector3, knee: Vector3, ankle: Vector3, radius: number): void => {
    axis.subVectors(ankle, hip);
    if (axis.lengthSq() < 1e-10) return;
    axis.normalize();
    arm.subVectors(knee, hip);
    /** how much room is missing around the joint and halfway along both bones, swivelled by `angle` */
    const lacking = (angle: number): number => {
      trial.copy(arm).applyAxisAngle(axis, angle).add(hip);
      upperMiddle.addVectors(hip, trial).multiplyScalar(0.5);
      lowerMiddle.addVectors(trial, ankle).multiplyScalar(0.5);
      return Math.max(...[trial, upperMiddle, lowerMiddle].map((point) => radius - surface.distanceTo(point)));
    };
    let least = lacking(0);
    if (least <= 0) return;
    let best = 0;
    for (let angle = STEP; angle <= MOST + 1e-6; angle += STEP) {
      for (const signed of [angle, -angle]) {
        const lacks = lacking(signed);
        if (lacks < least - 1e-4) [least, best] = [lacks, signed];
      }
      if (least <= 0) break;
    }
    if (least <= 0) {
      let blocked = best - Math.sign(best) * STEP;
      for (let i = 0; i < NARROWING; i++) {
        const middle = (blocked + best) / 2;
        if (lacking(middle) <= 0) best = middle;
        else blocked = middle;
      }
    }
    knee.copy(arm).applyAxisAngle(axis, best).add(hip);
  };
}
