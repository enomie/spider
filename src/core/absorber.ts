/**
 * Absorbing a landing without a break: the speed the body loses on touching down goes into a critically damped offset, so it
 * moves on at the speed it came with, is braked over its legs and comes back.
 */
import { Vector3 } from 'three';

/** shortest time to full depth, seconds */
const QUICKEST = 0.02;

export function createAbsorber() {
  const lost = new Vector3();
  let age = 0;
  /** seconds to the deepest point; 0 while nothing is absorbed */
  let time = 0;

  return {
    /** `speed` lost on touching down, at most `depth` to give way, deepest after `slowest` seconds at the latest */
    hit(speed: Vector3, depth: number, slowest: number): void {
      lost.copy(speed);
      age = 0;
      // the deepest point of v t exp(-t / time) is v time / e
      time = Math.max(QUICKEST, Math.min(slowest, (depth * Math.E) / Math.max(speed.length(), 1e-6)));
    },
    step(dt: number): void {
      age += dt;
    },
    release(): void {
      time = 0;
    },
    /** of the body from where the legs carry it */
    offset(out: Vector3): Vector3 {
      return time > 0 ? out.copy(lost).multiplyScalar(age * Math.exp(-age / time)) : out.set(0, 0, 0);
    },
  };
}
