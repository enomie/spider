/** One tick on its feet: it turns, speeds up or stops, the footwork steps, and the pelvis follows. */
import { MathUtils, Vector3 } from 'three';
import { cadenceFor } from '../gait';
import type { GaitDefinition } from '../../shared/creature-definition';
import type { Surface } from '../surface';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import { wrapAngle } from '../math';
import type { MoveInput } from '../move-input';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import { createAhead } from './upright-ahead';
import { STRAIGHTEST } from '../ik';
import type { UprightBones } from './upright-bones';
import type { createRockedFeet } from './upright-feet';
import type { createLeap } from './upright-leap';
import type { UprightState } from './upright-state';
import { DROP, EASE, RADIANS, UP } from './upright-shared';

/** a standing foot this far from its place is brought there, meters */
const SETTLED = 0.09;
/** fastest the pelvis moves up or down, meters per second */
const FASTEST_RISE = 1.2;

export interface WalkOptions {
  surface: Surface;
  footwork: ReturnType<typeof createFootwork>;
  /** the hips */
  girdle: Girdle;
  bones: UprightBones;
  state: UprightState;
  leap: ReturnType<typeof createLeap>;
  footOf: ReturnType<typeof createRockedFeet>;
}

export function createWalk({ surface, footwork, girdle, bones, state, leap, footOf }: WalkOptions) {
  const motion = HUMANOID_MOTION;
  const { legs, lengthOf, height, radius } = bones;
  const { position, forward, read } = state;
  const { isBlocked, measureSlope } = createAhead(surface, state);
  const from = new Vector3();
  const hit = new Vector3();

  return (dt: number, input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    let turned = 0;
    if (strength > 0) {
      const difference = Math.atan2(input.x, input.z) - state.heading;
      const shortest = wrapAngle(difference);
      const most = motion.turnRate * RADIANS * dt;
      turned = MathUtils.clamp(shortest, -most, most);
      state.heading += turned;
      // far off its way it turns first, then sets off
      state.facing = Math.max(0, 2 * Math.cos(shortest) - 1);
    }
    forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    girdle.forward.copy(forward);
    state.slope += (measureSlope() - state.slope) * Math.min(1, EASE / 2 * dt);
    const climbing = Math.min(1, Math.abs(state.slope) / (motion.steepest * RADIANS));
    const fast = input.isSprinting ? state.runSpeed : motion.walk.speed;
    const blocked = isBlocked();
    // gathering itself from a stand it stays where it is
    const goal = blocked || (leap.coil > 0 && state.speed < motion.walk.speed / 2) ? 0 : strength * state.facing * fast * (1 - climbing / 2);
    const up = (state.running > 0 ? motion.run.acceleration : motion.walk.acceleration) * dt;
    const down = (blocked || state.running > 0 ? motion.run.brake : motion.walk.acceleration) * dt;
    state.speed += MathUtils.clamp(goal - state.speed, -down, up);
    state.running = MathUtils.smoothstep(state.speed, ...motion.run.from);
    state.sprinting = MathUtils.clamp((state.speed - motion.run.from[1]) / (motion.run.speed - motion.run.from[1]), 0, 1);
    girdle.point.addScaledVector(forward, state.speed * dt);
    read();
    // between the ground under the hips and that under the feet, so a step does not throw them up
    const below = surface.groundBelow(position, motion.stepOver * 2, DROP);
    if (below === null || below < position.y - motion.stepOver) {
      leap.fall(forward, state.speed);
      return;
    }
    {
      const under = footwork.feet.reduce((sum, foot) => sum + (foot.point.y - radius) / 2, 0);
      girdle.point.y += ((below + under) / 2 + height - girdle.point.y) * Math.min(1, EASE / 2 * dt);
    }
    read();

    const { phases } = motion.walk;
    const mix = (of: (gait: GaitDefinition) => number) => MathUtils.lerp(of(motion.walk.gait), of(motion.run.gait), state.running);
    const gait: GaitDefinition = {
      ...motion.walk.gait,
      swingFraction: mix((g) => g.swingFraction),
      maxStride: mix((g) => g.maxStride),
      minCadence: mix((g) => g.minCadence),
      stepHeight: mix((g) => g.stepHeight) * MathUtils.lerp(1, MathUtils.lerp(motion.run.jog, 1, state.sprinting), state.running),
    };
    const tightness = dt > 0 ? Math.min(1, Math.abs(turned) / (motion.turnRate * RADIANS * dt)) : 0;
    // turning on the spot it takes quicker steps, so the feet keep up
    const cadence = Math.max(cadenceFor(gait, state.speed), tightness * motion.turnCadence);
    const isMoving = state.speed > 0.05 || Math.abs(turned) > 1e-3;
    const side = hit.crossVectors(UP, forward);
    const isApart = footwork.feet.some(({ point, definition: foot }) =>
      from.copy(girdle.point).addScaledVector(side, foot.rest.x).addScaledVector(forward, foot.rest.z).setY(point.y).distanceTo(point) > SETTLED);
    if (isMoving || isApart || footwork.feet.some((foot) => foot.isSwinging)) state.cycle += cadence * dt;
    footwork.update(dt, girdle, girdle, {
      cycle: state.cycle, phases, gait, cadence, speed: state.speed, isMoving, isSprinting: false, curving: tightness,
      stance: ((1 - gait.swingFraction) / cadence) * MathUtils.lerp(1, motion.run.reach, state.running),
      isClearing: true,
    });

    const ease = Math.min(1, EASE * dt);
    const [left, right] = footwork.feet as [(typeof footwork.feet)[number], (typeof footwork.feet)[number]];
    state.lead += (MathUtils.clamp(from.subVectors(left.point, right.point).dot(forward) / gait.maxStride, -1, 1) - state.lead) * ease;
    // over the foot that stands
    const over = left.isSwinging === right.isSwinging ? 0 : left.isSwinging ? -1 : 1;
    state.sway += (over * motion.hips.sway - state.sway) * ease * 0.6;
    footwork.feet.forEach((foot, i) => {
      const sole = state.soles[i]!;
      if (foot.isSwinging) {
        const difference = state.heading - sole.heading;
        sole.heading += wrapAngle(difference) * ease;
      }
      /** how far ahead of its place the foot is */
      const ahead = from.subVectors(foot.point, girdle.point).dot(forward) - foot.definition.rest.z;
      const push = MathUtils.smoothstep(-ahead, 0.05, 0.35) * MathUtils.lerp(motion.roll.push, motion.run.push, state.running);
      // running it lands flat on the ball
      const strike = MathUtils.smoothstep(ahead, 0.1, 0.35) * motion.roll.strike * (1 - state.running);
      const wanted = (push - strike) * RADIANS * Math.min(1, state.speed / motion.walk.speed);
      sole.roll += (wanted - sole.roll) * ease;
      sole.normal.lerp(foot.normal.y > 0.7 ? foot.normal : UP, ease).normalize();
    });

    // as high as both legs still reach their ankles
    const hips = from.copy(girdle.point).addScaledVector(side, state.sway);
    // down on bent knees, lowest over the standing foot and highest in flight
    const flight = gait.swingFraction / 2 - 0.25;
    const bounce = Math.cos(4 * Math.PI * (state.cycle - flight)) * motion.run.bounce;
    const base = girdle.point.y - motion.run.squat * state.running;
    state.bounceHeight = bounce * state.running;
    let highest = base;
    footwork.feet.forEach((foot, i) => {
      // running, a foot in the air does not hold the pelvis down
      if (state.running > 0.5 && foot.isSwinging) return;
      const { ankle } = footOf(i);
      const { thigh, shank } = legs[i]!;
      const reach = (lengthOf(thigh) + lengthOf(shank)) * STRAIGHTEST;
      const flat = Math.hypot(hips.x + side.x * foot.definition.mount.x - ankle.x, hips.z + side.z * foot.definition.mount.x - ankle.z);
      highest = Math.min(highest, ankle.y + Math.sqrt(Math.max(0, reach ** 2 - flat ** 2)));
    });
    const fastest = FASTEST_RISE * dt;
    highest = Math.min(base, highest - state.bounceHeight);
    state.rise += MathUtils.clamp((highest - state.rise) * Math.min(1, 2 * EASE * dt), -fastest, fastest);
  };
}
