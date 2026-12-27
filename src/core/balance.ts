/** how far the body leans with all legs of one side or end gone, radians, and how much it sinks, in stance heights */
const SAG = { roll: 0.4, pitch: 0.3, drop: 0.35 };
/** with fewer whole legs than this share, the creature cannot carry itself */
const CARRYING = 0.5;
/** share of jump strength lost per share of legs lost, and the least that stays */
const JUMP = { loss: 1.2, least: 0.35 };
/** a surface whose normal points up at least this much is floor: no grip needed to stay on it */
const FLOOR = 0.7;
/** share of whole legs needed to hold a wall and a ceiling */
const HOLD = { wall: 0.65, ceiling: 0.8 };

export interface Balance {
  /** radians about the forward axis; positive lifts the left side */
  roll: number;
  /** radians about the left axis; positive lowers the front */
  pitch: number;
  /** how much the body sinks, in stance heights */
  drop: number;
  /** too few legs, or none on one side */
  isDowned: boolean;
  /** share of the jump strength left */
  jump: number;
  /** share of the legs still whole */
  whole: number;
}

/** Whether the creature can stay on a surface whose normal has the upward part `upward`, -1..1. */
export function canHold({ whole, isDowned }: Balance, upward: number): boolean {
  if (upward > FLOOR) return true;
  return !isDowned && whole >= HOLD.wall + (HOLD.ceiling - HOLD.wall) * Math.max(0, -upward);
}

/** How the body sags on the legs still whole. Legs are ordered pair by pair, front to back, left before right. */
export function balanceOf(isIntact: readonly boolean[]): Balance {
  const half = isIntact.length / 2;
  /** share of the legs picked by `isIn` that are gone */
  const lost = (isIn: (i: number) => boolean): number => {
    const group = isIntact.filter((_, i) => isIn(i));
    return group.length === 0 ? 0 : group.filter((whole) => !whole).length / group.length;
  };
  const left = lost((i) => i % 2 === 0);
  const right = lost((i) => i % 2 === 1);
  const front = lost((i) => Math.floor(i / 2) < half / 2);
  const rear = lost((i) => Math.floor(i / 2) >= half / 2);
  const all = lost(() => true);
  return {
    roll: (right - left) * SAG.roll,
    pitch: (front - rear) * SAG.pitch,
    drop: all * SAG.drop,
    isDowned: 1 - all < CARRYING || left === 1 || right === 1,
    jump: Math.max(JUMP.least, 1 - all * JUMP.loss),
    whole: 1 - all,
  };
}
