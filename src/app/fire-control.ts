/** Trigger and magazine of what is held: when a round leaves and when the magazine has to be changed. */
import type { Holdable } from '../shared/holdable';

export function createFireControl({ fire }: Holdable) {
  let rounds = fire.rounds;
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
        rounds = fire.rounds;
        isReloading = false;
      }
      seen = reloads;
      wait = Math.max(0, wait - seconds);
      const isPulled = isPressed || (isHeld && (fire.isAutomatic || !wasHeld));
      wasHeld = isHeld;
      if (!isPulled || isReloading || wait > 0) return false;
      if (rounds === 0) {
        isReloading = true;
        return false;
      }
      rounds--;
      shots++;
      wait = fire.interval;
      return true;
    },
    reload(): void {
      if (rounds < fire.rounds) isReloading = true;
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
