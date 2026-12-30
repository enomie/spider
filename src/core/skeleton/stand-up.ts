/**
 * Rearing up on the hind legs and coming down again, standing, the same for every backboned animal. Going up, the weight
 * goes back over the hind paws first, then the forepaws leave the ground and the trunk rises; coming down, the forepaws
 * reach for the ground ahead and carry from the moment they are on it.
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import type { GaitState } from './gait-state';

/** how quickly it swings into the new posture, per second: a damped swing without overshoot */
const EAGER = 3;
/** of the way up, where the forepaws leave the ground */
export const LIFTS = 0.2;
/** this near the ground it is down again, and this near the top up */
const DOWN = 0.005;
/** how far below and ahead of its shoulder a forepaw hangs, in lengths of the arm: nearly stretched, never folded up */
const HANG = [0.85, 0.2] as const;
/** of the way up, where the arms hang */
export const HUNG = 0.85;

export interface StandUpOptions {
  footwork: ReturnType<typeof createFootwork>;
  surface: Surface;
  height: number;
  state: GaitState;
  /** where the shoulder joints are, midway, with the trunk as far up as it is now */
  shoulders(front: Girdle, rear: Girdle, upright: number): Vector3;
}

export function createStandUp({ footwork, surface, height, state, shoulders }: StandUpOptions) {
  let speed = 0;
  let isWanted = false;
  /** whether the swing of the arms is measured from where they stood */
  let hasReach = true;
  /** where each forepaw stood before it left the ground */
  const stood = footwork.feet.map(() => new Vector3());
  /** from its shoulder to where it stood */
  const reach = footwork.feet.map(() => new Vector3());
  const shoulder = new Vector3();
  const hanging = new Vector3();
  const swung = new Vector3();
  const side = new Vector3();

  return {
    set isWanted(value: boolean) {
      isWanted = value;
    },
    get isWanted() {
      return isWanted;
    },
    /** as one that already stands reared up, taking over from the upright gait */
    startUp(): void {
      isWanted = true;
      state.upright = 1;
      for (const [i, foot] of footwork.feet.entries()) stood[i]!.copy(foot.point);
      hasReach = false;
    },
    /** advances `dt`; false while it is down on all fours and stays so */
    step(dt: number, front: Girdle, rear: Girdle, mayChange: boolean): boolean {
      // while it may not change it stays as it is
      const target = mayChange ? Number(isWanted) : state.upright;
      if (!target && state.upright === 0) return false;
      const before = state.upright;
      speed += (EAGER * EAGER * (target - before) - 2 * EAGER * speed) * dt;
      state.upright = MathUtils.clamp(before + speed * dt, 0, 1);
      if (!target && state.upright < DOWN) [state.upright, speed] = [0, 0];
      if (target === 1 && state.upright > 1 - DOWN) [state.upright, speed] = [1, 0];
      const chest = shoulders(front, rear, state.upright);
      // how far the arms have swung down to hang
      const hung = MathUtils.smoothstep(state.upright, LIFTS, HUNG);
      footwork.feet.forEach((foot, i) => {
        const { isFront, length, mount, rest } = foot.definition;
        if (!isFront) return;
        shoulder.copy(chest).addScaledVector(side.crossVectors(front.up, front.forward), mount.x);
        side.crossVectors(front.up, front.forward);
        // one that started up there comes down on the spot under its shoulders as they will be
        if (!hasReach) {
          reach[i]!.subVectors(stood[i]!, shoulders(front, rear, LIFTS)).addScaledVector(side, -mount.x);
          shoulders(front, rear, state.upright);
        }
        if (state.upright <= LIFTS) {
          // on the ground: put down where it left it, and carrying again
          if (foot.isSwinging) footwork.set(i, stood[i]!);
          else stood[i]!.copy(foot.point);
          // where that is from its shoulder, to swing from and back to
          reach[i]!.subVectors(foot.point, shoulder);
          return;
        }
        // a hand in the air goes with its shoulder: it swings about it between the ground and hanging, never folding up
        hanging.set(0, 0, 0).addScaledVector(front.up, -length * HANG[0]).addScaledVector(front.forward, length * HANG[1]);
        const far = MathUtils.lerp(reach[i]!.length(), hanging.length(), hung);
        swung.copy(reach[i]!).normalize().lerp(hanging.normalize(), hung).setLength(far).add(shoulder);
          const ground = surface.groundBelow(swung, height, height * 2);
        if (ground !== null) swung.y = Math.max(swung.y, ground + rest.height);
        footwork.carry(i, swung, dt);
      });
      hasReach = true;
      return true;
    },
  };
}
