import type { GaitDefinition } from '../shared/creature-definition';

/** Cycles per second needed so no planted foot is left further behind than the stride allows. */
export function cadenceFor(gait: GaitDefinition, footSpeed: number): number {
  return Math.max(gait.minCadence, ((1 - gait.swingFraction) * footSpeed) / gait.maxStride);
}

/** Progress 0..1 through the swing of a leg, or null while it should stand. */
export function swingProgress(gait: GaitDefinition, cycle: number, phase: number): number | null {
  const local = (((cycle - phase) % 1) + 1) % 1;
  return local < gait.swingFraction ? local / gait.swingFraction : null;
}
