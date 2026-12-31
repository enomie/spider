/**
 * Where one stands between all fours (0) and reared up on its hind legs (1), `GaitState.upright`: the one place that says
 * what counts from where on.
 */
import { MathUtils } from 'three';

/** of the way up, where the forepaws leave the ground */
export const LIFTS = 0.2;
/** of the way up, where the arms hang */
const HUNG = 0.85;

/** its forepaws are off the ground: it goes on two legs */
export const isOnTwoLegs = (upright: number): boolean => upright > LIFTS;

/**
 * How far trunk and head have turned into how they are carried reared up, 0..1: not before the hips and shoulders rise,
 * or the shoulders leave the reach of arms that still carry them.
 */
export const trunkTurned = (upright: number): number => MathUtils.clamp(MathUtils.inverseLerp(LIFTS / 2, 1, upright), 0, 1);

/** how far what only hands off the ground do has set in, 0..1 */
export const armsFreed = (upright: number): number => MathUtils.smoothstep(upright, LIFTS, 1);

/** how far its arms have come to hang, 0..1 */
export const armsHung = (upright: number): number => MathUtils.smoothstep(upright, LIFTS, HUNG);
