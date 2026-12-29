/**
 * Getting up by its own strength: on its back it turns over first, in any other lie it just stands up. From a side, it
 * turns over only where standing up does not get there. It only ever works the muscles of the ragdoll.
 */
import { isOnBack, type PostureSense } from './posture';
import { createRollOver, type Muscles } from './roll-over';
import { createStandUp, hasStoodUp } from './stand-up';

/** how far its back points up, -1..1, for it to lie on a side rather than on its belly */
const ON_SIDE = 0.5;
const STAND_TRIES = 3;

/** `standing` holds the angle of each segment of each leg as the movement stands */
export function createGetUp(muscles: Muscles & { angles(): number[][] }, standing: readonly (readonly number[])[], sense: () => PostureSense) {
  const up = (): number => muscles.lean().up;
  let roll = isOnBack(up()) ? createRollOver(muscles, sense) : undefined;
  let stand: ReturnType<typeof createStandUp> | undefined;
  let tries = 0;
  let isStanding = false;
  return {
    get isStanding() {
      return isStanding;
    },
    /** call before the ragdoll's update; false once it stands, or has done what it can */
    update(dt: number): boolean {
      if (roll) {
        if (roll.update(dt)) return true;
        roll = undefined;
        if (isOnBack(up())) return false;
      }
      if (stand) {
        if (stand.update(dt)) return true;
        stand = undefined;
        isStanding = hasStoodUp(muscles, standing);
        if (isStanding || tries === STAND_TRIES) return false;
        if (up() < ON_SIDE) {
          roll = createRollOver(muscles, sense);
          return true;
        }
      }
      if (isStanding || tries === STAND_TRIES) return false;
      tries++;
      stand = createStandUp(muscles, standing);
      stand.update(dt);
      return true;
    },
  };
}
