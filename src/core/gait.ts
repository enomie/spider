import type { GaitDefinition } from '../shared/creature-definition';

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
