/** The pose body nets are made and shaped in, by joint angles. */
import type { JointAngles } from '../../core/skeleton/skeleton';

/** arms held out level with the palms down, as character parts are drawn */
export const HUMANOID_BIND: JointAngles = { upperArm: { side: -84, twist: -40 }, forearm: { twist: -40 } };
