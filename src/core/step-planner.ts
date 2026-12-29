/**
 * The one rule by which a standing foot lifts, for every body with any number of legs. Bodies differ by the data they
 * pass in: their gait, their phases, and what counts as lost, stretched or astray for them.
 */
import { createStepTurn, takeStepInTurn, type StepTurn } from './gait';
import type { GaitDefinition } from '../shared/creature-definition';

/** cycles a foot stands before a stretched leg may lift it out of turn, so it does not flutter */
const STAND = 0.15;

export interface Stepper {
  /** its turns to step */
  turn: StepTurn;
  /** cycles since it last lifted, and how many that swing was to take */
  swung: number;
  swingCycles: number;
}

export const createStepper = (swingCycles = 0): Stepper => ({ turn: createStepTurn(), swung: 0, swingCycles });

export interface StepState {
  cycle: number;
  phase: number;
  /** cycles gone by since the last look */
  passed: number;
  /** away from where it belongs, or its body is on the way */
  isWanted: boolean;
  /** nothing under it: it has nothing to wait for */
  isLost: boolean;
  /** further from its joint than the leg is long: it lifts out of turn, but not out of line with its neighbors */
  isStretched: boolean;
}

/** How long the swing that starts now takes, in cycles, or null while the foot stays down. */
export function planStep(
  stepper: Stepper, gait: Pick<GaitDefinition, 'swingFraction' | 'isOverlapping'>, state: StepState,
  neighbors: readonly (readonly [number, number])[], isSwinging: (leg: number) => boolean, i: number,
): number | null {
  const { cycle, phase, passed, isWanted, isLost, isStretched } = state;
  stepper.swung += passed;
  const taken = takeStepInTurn(stepper.turn, gait, cycle, phase, isWanted, neighbors, isSwinging, i);
  let { cycles } = taken;
  if (cycles === null && (isLost || (isStretched && !taken.isHeld && stepper.swung - stepper.swingCycles > STAND))) {
    cycles = gait.swingFraction;
    stepper.turn.isWaiting = false;
  }
  if (cycles !== null) [stepper.swung, stepper.swingCycles] = [0, cycles];
  return cycles;
}
