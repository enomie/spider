import type { GaitDefinition } from '../shared/creature-definition';

/**
 * The one pattern of all walkers: share of the cycle at which a leg lifts, from the number of leg pairs alone. Left and
 * right alternate, and each pair follows the one behind it by half a cycle; with two pairs by a quarter, so that four
 * legs lift one after another.
 */
export function legPhase(pair: number, isRight: boolean, pairCount: number): number {
  const step = pairCount === 2 ? 0.25 : 0.5;
  return ((pairCount - 1 - pair) * step + (isRight ? 0 : 0.5)) % 1;
}

/** between two phases, the short way round the cycle */
export function mixPhase(from: number, to: number, share: number): number {
  const way = ((((to - from) % 1) + 1.5) % 1) - 0.5;
  return (((from + way * share) % 1) + 1) % 1;
}

/** of one leg pair, left foot first */
export const BIPED_PHASES: readonly number[] = [legPhase(0, true, 1), legPhase(0, false, 1)];

/** Cycles per second needed so no planted foot is left further behind than the stride allows. */
export function cadenceFor(gait: GaitDefinition, footSpeed: number): number {
  return Math.max(gait.minCadence, ((1 - gait.swingFraction) * footSpeed) / gait.maxStride);
}

/**
 * Pairs of neighboring legs among those still whole. Legs are ordered pair by pair, front to back, left before right.
 */
export function legNeighbors(isIntact: readonly boolean[]): [number, number][] {
  const neighbors: [number, number][] = [];
  const last: (number | undefined)[] = [undefined, undefined];
  isIntact.forEach((whole, i) => {
    if (!whole) return;
    const ahead = last[i % 2];
    if (ahead !== undefined) neighbors.push([ahead, i]);
    last[i % 2] = i;
    if (i % 2 === 1 && isIntact[i - 1]) neighbors.push([i - 1, i]);
  });
  return neighbors;
}

/** one of `count` turns for each whole leg, different for neighbors; null if that many do not suffice */
function takeTurns(isIntact: readonly boolean[], count: number): number[] | null {
  const neighbors = legNeighbors(isIntact);
  const turns = isIntact.map(() => -1);
  const assign = (i: number): boolean => {
    if (i === turns.length) return true;
    if (!isIntact[i]) return assign(i + 1);
    for (let turn = 0; turn < count; turn++) {
      if (neighbors.some(([a, b]) => b === i && turns[a] === turn)) continue;
      turns[i] = turn;
      if (assign(i + 1)) return true;
    }
    turns[i] = -1;
    return false;
  };
  return assign(0) ? turns : null;
}

/**
 * Phases and swing fraction after losing legs. A gait in which neighbors never swing together stays one: the whole legs
 * take turns anew, and where two turns are not enough there are three with shorter swings. Gaits in which neighbors
 * overlap anyway, like the waves of a centipede, keep their rhythm.
 */
export function adaptGait(
  { swingFraction }: Pick<GaitDefinition, 'swingFraction'>,
  phases: readonly number[],
  isIntact: readonly boolean[],
): { phases: number[]; swingFraction: number } {
  const unchanged = { phases: [...phases], swingFraction };
  const isApart = ([a, b]: [number, number]): boolean => {
    const apart = Math.abs(phases[a]! - phases[b]!) % 1;
    return Math.min(apart, 1 - apart) >= swingFraction - 1e-6;
  };
  if (isIntact.every(Boolean) || !legNeighbors(isIntact.map(() => true)).every(isApart)) return unchanged;
  for (let count = 2; count <= 4; count++) {
    const turns = takeTurns(isIntact, count);
    if (!turns) continue;
    return {
      // stumps keep their own beat
      phases: phases.map((phase, i) => (isIntact[i] ? turns[i]! / count : phase)),
      swingFraction: Math.min(swingFraction, 1 / count),
    };
  }
  return unchanged;
}

/** Progress 0..1 through the swing of a leg, or null while it should stand. */
export function swingProgress(gait: GaitDefinition, cycle: number, phase: number): number | null {
  const local = (((cycle - phase) % 1) + 1) % 1;
  return local < gait.swingFraction ? local / gait.swingFraction : null;
}

/** where one leg is with its turns to step */
export interface StepTurn {
  /** the gait cycle it last stepped in: it steps once in each */
  taken: number;
  /** its turn has come and it waits for a neighbor to come down */
  isWaiting: boolean;
}

export const createStepTurn = (): StepTurn => ({ taken: -Infinity, isWaiting: false });

/** whether a neighbor of leg `i` is in the air, which keeps it on the ground */
export const isNeighborSwinging = (neighbors: readonly (readonly [number, number])[], isSwinging: (leg: number) => boolean, i: number): boolean =>
  neighbors.some(([a, b]) => (a === i && isSwinging(b)) || (b === i && isSwinging(a)));

/** share of a swing window after which a turn that has not been taken yet still counts */
const LATE = 0.5;

/**
 * The one rhythm of all legs: a standing leg steps when its turn comes, once in each cycle, and not while it is held.
 * Returns how long its swing is to take, in cycles, or null while it stays where it is. A leg that had to wait swings
 * the faster for it, by half a swing at most.
 */
export function takeStep(
  turn: StepTurn, gait: Pick<GaitDefinition, 'swingFraction'>, cycle: number, phase: number, isWanted: boolean, isHeld: boolean,
): number | null {
  const progress = swingProgress(gait as GaitDefinition, cycle, phase);
  const now = Math.floor(cycle - phase);
  if (!isWanted) turn.isWaiting = false;
  else if (progress !== null && progress < LATE && now !== turn.taken) [turn.taken, turn.isWaiting] = [now, true];
  if (!turn.isWaiting || isHeld) return null;
  turn.isWaiting = false;
  return gait.swingFraction * (1 - Math.min(LATE, progress ?? LATE));
}

/**
 * The turn to step of a foot that waits for its neighbors: it stays down while one of them is in the air, unless the
 * gait lets them overlap anyway.
 */
export function takeStepInTurn(
  turn: StepTurn, gait: Pick<GaitDefinition, 'swingFraction' | 'isOverlapping'>, cycle: number, phase: number, isWanted: boolean,
  neighbors: readonly (readonly [number, number])[], isSwinging: (leg: number) => boolean, i: number,
): { isHeld: boolean; cycles: number | null } {
  // swings longer than half a cycle cannot take turns: such a gait overlaps by its own data
  const isHeld = !gait.isOverlapping && gait.swingFraction <= 0.5 && isNeighborSwinging(neighbors, isSwinging, i);
  return { isHeld, cycles: takeStep(turn, gait, cycle, phase, isWanted, isHeld) };
}
