/**
 * The base of all idle motion: a circle function of the time, the same for every creature. Breathing, the slow sway of
 * feelers and the wave of a tail are this with their own period and size.
 */

/** -1..1, once around per `period`; `lag` shifts it back, in turns */
export const computeIdleWave = (time: number, period: number, lag = 0): number => Math.sin(2 * Math.PI * (time / period - lag));
