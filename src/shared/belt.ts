/** Where magazines sit round the hips: a belt, x left, y up, z ahead from the middle of the hips, meters. */
import type { Triple } from './holdable';

const BELT = { side: 0.19, ahead: 0.14, up: 0 };

/** the point of the belt at `angle`, radians from the front to the left */
export const beltPoint = (angle: number): Triple => [Math.sin(angle) * BELT.side, BELT.up, Math.cos(angle) * BELT.ahead];
