/**
 * The support hand changes the magazine: to it on what is held, to the pouch, back, and onto its grip again. Each leg
 * starts when the hand has arrived; there is no timeline. Its way is kept in the space of what is held, so it goes
 * along with a moving body.
 */
import { Quaternion, Vector3 } from 'three';

export interface HandSpot {
  wrist: Vector3;
  turn: Quaternion;
}

/** meters and radians per second the hand goes between them */
const HAND_SPEED = 1.3;
const HAND_TURN = 9;

const LEGS = ['magazine', 'pouch', 'insert', 'grip'] as const;

export function createReload() {
  let leg = -1;
  let done = 0;
  const at: HandSpot = { wrist: new Vector3(), turn: new Quaternion() };

  return {
    /**
     * The hand's spot `seconds` on, all spots in the space of what is held; null with nothing to do. `isWanted` starts it.
     */
    step(seconds: number, isWanted: boolean, spots: { grip: HandSpot; magazine: HandSpot; pouch: HandSpot }): HandSpot | null {
      if (leg < 0) {
        if (!isWanted) return null;
        leg = 0;
        at.wrist.copy(spots.grip.wrist);
        at.turn.copy(spots.grip.turn);
      }
      const goal = LEGS[leg] === 'insert' ? spots.magazine : spots[LEGS[leg] as 'magazine' | 'pouch' | 'grip'];
      const way = goal.wrist.clone().sub(at.wrist);
      const most = HAND_SPEED * seconds;
      if (way.length() <= most) at.wrist.copy(goal.wrist);
      else at.wrist.add(way.setLength(most));
      at.turn.rotateTowards(goal.turn, HAND_TURN * seconds);
      if (at.wrist.equals(goal.wrist)) {
        if (LEGS[leg] === 'insert') done++;
        leg = leg + 1 < LEGS.length ? leg + 1 : -1;
      }
      return at;
    },
    /** whether the magazine is out of what is held, in the hand */
    get isOut(): boolean {
      return LEGS[leg] === 'pouch' || LEGS[leg] === 'insert';
    },
    /** magazines put in so far */
    get done(): number {
      return done;
    },
    reset(): void {
      leg = -1;
    },
  };
}
