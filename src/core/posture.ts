/**
 * How a limp body lies and what each of its limbs would have to do to get it up, read from what is so right now. It
 * knows no animal: each hands it its trunk and limbs. Design: `docs/GETTING_UP.md`.
 */
import { Vector3 } from 'three';

export type Posture = 'belly' | 'side' | 'back';
export type Role = 'clear' | 'push' | 'swing' | 'catch' | 'free' | 'plant' | 'lift';

export interface LimbSense {
  /** +1 for the limbs on the +x side of the trunk, -1 for the others */
  side: 1 | -1;
  /** a front limb (arm) or a hind limb: they can make different moves */
  isFront: boolean;
  end: Vector3;
  /** whether its end rests on something */
  isTouching: boolean;
  /** whether it lies under the trunk */
  isTrapped: boolean;
}

export interface PostureSense {
  /** where the back of the trunk points, and its +x side, in the world */
  up: Vector3;
  side: Vector3;
  limbs: readonly LimbSense[];
}

export interface PostureReading {
  posture: Posture;
  /** the side it would roll over */
  rollSide: 1 | -1;
  roles: Role[];
}

/** how far the back points up to count as on its belly, and down to count as on its back: -1..1 */
const [ON_BELLY, ON_BACK] = [0.8, -0.5];
/** slower than this, a second, and it counts as not tipping */
const STILL = 0.05;
/** how far a side has to be lower than the other before the roll side changes */
const CLEARLY_LOWER = 0.15;

/** whether the back points down, `up` being how far it points up, -1..1: only then does one turn over to get up */
export const isOnBack = (up: number): boolean => up < 0;

export function createPosture() {
  let rollSide: 1 | -1 = 1;
  let isChosen = false;
  let last: number | undefined;
  return {
    read({ up, side, limbs }: PostureSense, dt: number): PostureReading {
      const isTipping = last !== undefined && up.y - last > STILL * dt;
      last = up.y;
      const posture: Posture = up.y > ON_BELLY ? 'belly' : up.y < ON_BACK ? 'back' : 'side';
      // downhill; once rolling it keeps to its side, which by then points anywhere
      if (posture === 'belly') isChosen = false;
      else if (!isChosen && (posture === 'side' || Math.abs(side.y) > CLEARLY_LOWER)) {
        rollSide = side.y > 0 ? -1 : 1;
        isChosen = true;
      } else if (!isChosen) rollSide = side.y > 0 ? -1 : 1;
      const isPlanted = limbs.every((limb) => limb.isTouching);
      const roles = limbs.map((limb): Role => {
        if (posture === 'belly') return isPlanted ? 'lift' : 'plant';
        if (limb.side !== rollSide) return limb.isTouching ? 'push' : 'swing';
        if (limb.isTrapped) return 'free';
        return isTipping && up.y > 0 ? 'catch' : 'clear';
      });
      return { posture, rollSide, roles };
    },
  };
}
