/** Runs a station without input: straight ahead, jumping where that gets nowhere, until it is through, stuck or has taken too long. */
import { Vector3 } from 'three';
import type { MoveInput } from '../core';

/** seconds it stays at the end before the next run */
const LINGER = 1;
/** seconds without headway that count as stuck */
const STALL_TIME = 4;
/** headway that counts, as a share of its height */
const STALL_REACH = 0.3;
const TIME_LIMIT = 45;
/** seconds without headway until it tries the jump key, and how long it holds it */
const JUMP_AFTER = 1.2;
const CHARGE_TIME = 0.4;

const AHEAD: MoveInput = { x: 0, z: 1, facing: { x: 0, z: 1 } };
const STILL: MoveInput = { x: 0, z: 0, facing: { x: 0, z: 1 } };

export function createAutopilot(end: number) {
  const mark = new Vector3();
  let elapsed = 0;
  let stalled = 0;
  let arrived = 0;
  /** seconds the jump key has been held; null while it is up */
  let charged: number | null = null;
  /** it has tried to jump where it now is */
  let hasJumped = false;

  return {
    reset(): void {
      elapsed = stalled = arrived = 0;
      charged = null;
      hasJumped = false;
      mark.set(0, 0, 0);
    },
    /** `isDone` asks for the next run; `isReleasing` lets go of the jump key; time only counts while it `isUp` */
    update(dt: number, center: Vector3, height: number, isUp: boolean): { input: MoveInput; isDone: boolean; isCharging?: boolean; isReleasing?: boolean } {
      if (!isUp) return { input: STILL, isDone: false };
      elapsed += dt;
      if (arrived > 0 || center.z >= end) {
        arrived += dt;
        return { input: STILL, isDone: arrived >= LINGER };
      }
      stalled += dt;
      if (center.distanceTo(mark) > height * STALL_REACH) {
        mark.copy(center);
        stalled = 0;
        hasJumped = false;
      }
      if (charged !== null) {
        charged += dt;
        if (charged < CHARGE_TIME) return { input: STILL, isDone: false, isCharging: true };
        charged = null;
        return { input: AHEAD, isDone: false, isReleasing: true };
      }
      if (!hasJumped && stalled >= JUMP_AFTER) {
        hasJumped = true;
        charged = 0;
      }
      return { input: AHEAD, isDone: stalled >= STALL_TIME || elapsed >= TIME_LIMIT };
    },
  };
}
