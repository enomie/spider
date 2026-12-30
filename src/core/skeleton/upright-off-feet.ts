/** One tick off its feet: in the air, on a wall or pulling up onto a ledge. */
import { MathUtils } from 'three';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import { BIPED_PHASES } from '../gait';
import { cycleAtTouchDown } from '../touch-down';
import type { MoveInput } from '../move-input';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import type { createClimb } from './upright-climb';
import type { createIdle } from './idle';
import type { createLeap } from './upright-leap';
import type { createMantle } from './upright-mantle';
import type { UprightState } from './upright-state';
import { EASE } from './upright-shared';
import { RADIANS, WORLD_UP } from '../math';

export interface OffFeetOptions {
  footwork: ReturnType<typeof createFootwork>;
  /** the hips */
  girdle: Girdle;
  state: UprightState;
  idle: ReturnType<typeof createIdle>;
  leap: ReturnType<typeof createLeap>;
  mantle: ReturnType<typeof createMantle>;
  climb: ReturnType<typeof createClimb>;
}

export function createOffFeet({ footwork, girdle, state, idle, leap, mantle, climb }: OffFeetOptions) {
  const motion = HUMANOID_MOTION;
  const { position, forward, read } = state;

  /** one tick off the ground: the hips and feet go where the leap takes them */
  const fly = (dt: number): void => {
    // how far the pelvis was off its place as it left the ground, given up in the air
    const carried = state.rise + state.bounceHeight - girdle.point.y;
    const landed = leap.fly(dt, state.speed);
    forward.copy(girdle.forward);
    state.heading = Math.atan2(forward.x, forward.z);
    if (landed !== null) {
      state.speed = landed;
      const { walk, run, jump } = motion;
      const [first, ...more] = leap.arrived;
      // the gait goes on from the foot that came down
      if (more.length === 0) {
        const swing = MathUtils.lerp(walk.gait.swingFraction, run.gait.swingFraction, state.running);
        state.cycle = cycleAtTouchDown(state.cycle, BIPED_PHASES[first!]!, swing);
      }
      footwork.touchDown(girdle, girdle, leap.arrived, jump.followTime, state.cycle, BIPED_PHASES);
    }
    read();
    state.rise = girdle.point.y + (landed === null ? carried * Math.exp(-EASE * dt) : 0);
    state.bounceHeight = 0;
    state.gaitShare *= 1 - Math.min(1, EASE * dt);
    state.duck *= 1 - Math.min(1, EASE * dt);
    state.steepness *= 1 - Math.min(1, EASE * dt);
    for (const sole of state.soles) {
      sole.heading = state.heading;
      sole.roll += ((leap.isAirborne ? motion.roll.strike * RADIANS : 0) - sole.roll) * Math.min(1, EASE * dt);
      sole.normal.lerp(WORLD_UP, Math.min(1, EASE * dt)).normalize();
    }
  };

  /** what every tick off its feet does to the rest of it */
  const offFeet = (dt: number): void => {
    forward.copy(girdle.forward);
    state.heading = Math.atan2(forward.x, forward.z);
    read();
    state.rise = girdle.point.y;
    state.bounceHeight = 0;
    state.speed = state.running = state.sprinting = state.slope = 0;
    state.duck *= 1 - Math.min(1, EASE * dt);
    state.gaitShare *= 1 - Math.min(1, EASE * dt);
    idle.step(dt, false);
    leap.step(dt, forward, 0, false);
    for (const sole of state.soles) {
      sole.heading = state.heading;
      sole.roll *= 1 - Math.min(1, EASE * dt);
      sole.normal.lerp(WORLD_UP, Math.min(1, EASE * dt)).normalize();
    }
  };

  /** back on its feet: each takes hold where it is in reach, else gets there by its own swing */
  const stand = (): void =>
    footwork.touchDown(girdle, girdle, [0, 1], motion.jump.followTime, state.cycle, BIPED_PHASES);

  /** one tick on a wall: the held direction into it goes up, away from it down */
  const scale = (dt: number, input: MoveInput): void => {
    const into = girdle.forward;
    const up = MathUtils.clamp(input.x * into.x + input.z * into.z, -1, 1);
    const along = MathUtils.clamp(input.x * into.z - input.z * into.x, -1, 1);
    const isDown = climb.step(dt, up, along);
    offFeet(dt);
    if (isDown) {
      climb.stop();
      stand();
      return;
    }
    // the top within reach: over it
    if (up <= 0.2) return;
    const ledge = mantle.find(position, forward);
    if (ledge && ledge.edge.y - girdle.point.y <= HUMANOID_MOTION.mantle.hang) {
      mantle.start(ledge, { ...climb.state });
      climb.stop();
    }
  };

  /** one tick on a ledge: hips and feet go where the mantling takes them */
  const pullUp = (dt: number): void => {
    const end = mantle.step(dt);
    offFeet(dt);
    if (end === 'stands') stand();
    else if (end === 'drops') leap.fall(forward, 0.8);
  };

  return { fly, scale, pullUp };
}
