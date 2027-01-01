/** Trigger and magazine of what is held: when a round leaves and when the magazine has to be changed. */
import type { Holdable } from '../shared/holdable';

export function createFireControl({ fire, spares: { count } }: Holdable) {
  let rounds = fire.rounds;
  /** what is left in each magazine on the belt; they keep it */
  const spares = Array.from({ length: count }, () => fire.rounds);
  const fullest = (): number => spares.indexOf(Math.max(...spares));
  let shots = 0;
  let wait = 0;
  let isReloading = false;
  let seen: number | null = null;
  let wasHeld = false;

  return {
    /**
     * `seconds` on. `isHeld`: the trigger is down; `isPressed`: it was pulled since the last call; `reloads`: magazines
     * the hands have put in. True if a round leaves now.
     */
    update(seconds: number, { isHeld, isPressed, reloads }: { isHeld: boolean; isPressed: boolean; reloads: number }): boolean {
      seen ??= reloads;
      if (reloads > seen && isReloading) {
        const best = fullest();
        [rounds, spares[best]] = [spares[best]!, rounds];
        isReloading = false;
      }
      seen = reloads;
      wait = Math.max(0, wait - seconds);
      const isPulled = isPressed || (isHeld && (fire.isAutomatic || !wasHeld));
      wasHeld = isHeld;
      if (!isPulled || isReloading || wait > 0) return false;
      if (rounds === 0) {
        isReloading = spares[fullest()]! > 0;
        return false;
      }
      rounds--;
      shots++;
      wait = fire.interval;
      return true;
    },
    reload(): void {
      if (spares[fullest()]! > rounds) isReloading = true;
    },
    /** magazines on the belt with something in them */
    get magazines() {
      return spares.filter((left) => left > 0).length;
    },
    get rounds() {
      return rounds;
    },
    get shots() {
      return shots;
    },
    get isReloading() {
      return isReloading;
    },
  };
}
