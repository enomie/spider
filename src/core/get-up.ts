/**
 * Getting up by its own strength: from its back it turns over first, on its belly it stands up, a stand that fails is
 * tried again. It only ever works the muscles of the ragdoll.
 */
import type { PostureSense } from './posture';
import { createRollOver, type Muscles } from './roll-over';
import { createStandUp, hasStoodUp } from './stand-up';

/** how far its back points down or sideways before it has to turn over first */
const ON_BACK = 0.5;
const STAND_TRIES = 3;

/** `standing` holds the angle of each segment of each leg as the movement stands */
export function createGetUp(muscles: Muscles & { angles(): number[][] }, standing: readonly (readonly number[])[], sense: () => PostureSense) {
  const isOnBack = (): boolean => muscles.lean().up < ON_BACK;
  let roll = isOnBack() ? createRollOver(muscles, sense) : undefined;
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
        if (isOnBack()) return false;
      }
      if (stand?.update(dt)) return true;
      if (stand) isStanding = hasStoodUp(muscles, standing);
      if (isStanding || isOnBack() || tries === STAND_TRIES) return false;
      tries++;
      stand = createStandUp(muscles, standing);
      stand.update(dt);
      return true;
    },
  };
}
