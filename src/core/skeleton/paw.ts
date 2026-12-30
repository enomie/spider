/** What the parts of the footwork share: a paw as they move it, and from where on a surface counts as what. */
import { Vector3 } from 'three';
import type { FootworkSettings } from '../../shared/skeleton/animal-motion';
import { createLimb, createStepper } from '../step-planner';
import type { FootDefinition } from './footwork';

/** a surface leaning further than this (vertical part of its normal) is climbed */
export const STEEP = 0.7;
/** flatter than this it walks on a floor */
export const FLOOR = 0.95;
/** a standing paw this far from where it belongs steps there, meters */
export const SETTLE = 0.08;
/** fastest a swinging paw moves on top of twice the body speed, meters per second */
export const PAW_SPEED = 9;
/** share of its full length a leg reaches */
export const REACH = 0.96;
/** and the least: closer in, the leg would fold up and whip around */
const FOLDED = 0.4;
/** how far above its path a swinging paw looks for what is in the way, meters */
const CLEARANCE = 0.45;

export function createPaws(definitions: readonly FootDefinition[], height: number, mover: FootworkSettings) {
  return definitions.map((definition) => ({
    definition,
    point: new Vector3(),
    normal: new Vector3(0, 1, 0),
    isSwinging: false,
    isGripping: false,
    /** the planned foothold its swing heads for */
    target: null as Vector3 | null,
    /** its swing keeps time with the gait cycle */
    isScheduled: false,
    from: new Vector3(),
    /** how it moves through the air, world, meters per second */
    velocity: new Vector3(),
    last: new Vector3(),
    limb: createLimb({
      height, sole: definition.rest.height, length: definition.length, most: REACH, least: FOLDED, clearance: CLEARANCE, toe: mover.toeReach,
    }),
    ...createStepper(),
  }));
}

export type Paws = ReturnType<typeof createPaws>;
