/**
 * Jumping, falling and landing of one that walks upright: it crouches as it gathers itself, its hips fly a jump path or
 * fall, the feet are drawn up and reach down again, and the legs take up the landing.
 */
import { MathUtils, Vector3 } from 'three';
import { createAbsorber } from '../../core/absorber';
import { jumpPathPoint, planJumpPath, type JumpPath } from '../../core/jump';
import type { Surface } from '../../core/surface';
import { GRAVITY } from '../../shared/constants';
import { HUMANOID_MOTION } from '../shared/humanoid-motion';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';

const UP = new Vector3(0, 1, 0);
/** jump with no charge, as a share of the full one */
const MIN_POWER = 0.35;

export interface LeapOptions {
  surface: Surface;
  footwork: ReturnType<typeof createFootwork>;
  /** the hips */
  girdle: Girdle;
  /** of the hips over the ground, standing */
  height: number;
}

export function createLeap({ surface, footwork, girdle, height }: LeapOptions) {
  const jump = HUMANOID_MOTION.jump;
  const absorber = createAbsorber();
  let isCharging = false;
  let isSprinting = false;
  let power = 0;
  /** how far it is gathered, 0..1 */
  let coil = 0;
  /** seconds until the feet leave the ground; null if no jump is coming */
  let push: number | null = null;
  let aimed: { point: Vector3; normal: Vector3 } | null = null;
  let isAirborne = false;
  let path: JumpPath | null = null;
  let time = 0;
  let spread = 0;
  const velocity = new Vector3();
  /** a fall or a leap with no aim ended harder than it can take */
  let isHurt = false;
  const hurt = (speed: number): void => {
    if (speed > jump.limpSpeed) isHurt = true;
  };
  const goal = new Vector3();
  const side = new Vector3();
  const hit = new Vector3();
  const before = new Vector3();

  const most = (share: number) => (isSprinting ? jump.sprintSpeed : jump.speed) * MathUtils.lerp(MIN_POWER, 1, share);

  const plan = (point: Vector3, normal: Vector3, share: number, speed: number): JumpPath | null => {
    if (normal.y < Math.cos(HUMANOID_MOTION.steepest * (Math.PI / 180))) return null;
    return planJumpPath(surface, girdle.point, goal.copy(point).addScaledVector(UP, height), most(share) + speed, jump.clearance);
  };

  /** the feet as they go through the air: `reach` 0 drawn up, 1 down where they will stand */
  const tuck = (dt: number, reach: number): void => {
    side.crossVectors(UP, girdle.forward);
    const share = Math.max(1 - Math.exp(-jump.tuck * dt), reach ** 3);
    for (const foot of footwork.feet) {
      const { rest } = foot.definition;
      goal.copy(girdle.point)
        .addScaledVector(side, rest.x)
        .addScaledVector(girdle.forward, MathUtils.lerp(-0.12, rest.z, reach))
        .addScaledVector(UP, -MathUtils.lerp(jump.drawn * height, height - rest.height, reach));
      foot.point.lerp(goal, share);
      foot.normal.copy(UP);
      foot.isSwinging = true;
    }
  };

  const takeOff = (route: JumpPath | null): void => {
    path = route;
    time = 0;
    isAirborne = true;
    absorber.release();
  };

  /** holds the ground again; returns the speed it goes on with */
  const land = (ground: number, arrival: Vector3, speed: number): number => {
    girdle.point.y = ground + height;
    isAirborne = false;
    const level = Math.hypot(arrival.x, arrival.z);
    const kept = Math.min(level, speed);
    const lost = arrival.clone().addScaledVector(girdle.forward, -kept);
    absorber.hit(lost, jump.depth, jump.absorbTime);
    footwork.place(girdle, girdle);
    return kept;
  };

  return {
    /** whether it has hit something hard enough to go limp since last asked */
    takeImpact(): boolean {
      const was = isHurt;
      isHurt = false;
      return was;
    },
    get isAirborne() {
      return isAirborne;
    },
    /** how far it is gathered, 0..1 */
    get coil() {
      return coil;
    },
    /** 0 on the ground .. 1 in the air, eased */
    get spread() {
      return spread;
    },
    charge(): void {
      if (!isAirborne && push === null) isCharging = true;
    },
    cancel(): void {
      isCharging = false;
      power = 0;
    },
    canJump(point: Vector3, normal: Vector3, speed: number): boolean {
      return !isAirborne && plan(point, normal, isCharging ? power : 1, speed) !== null;
    },
    release(target: { point: Vector3; normal: Vector3 } | null): void {
      if (!isCharging) return;
      isCharging = false;
      aimed = target && { point: target.point.clone(), normal: target.normal.clone() };
      push = jump.pushTime;
    },
    /** whether it flies on its own way, not aimed, toward `forward` */
    isFlyingAt(forward: Vector3): boolean {
      return isAirborne && path === null && velocity.dot(forward) > 0.5;
    },
    /** something else holds it: the flight is over */
    stop(): void {
      isAirborne = false;
      absorber.release();
    },
    /** walked off where there is nothing to step down to */
    fall(forward: Vector3, speed: number): void {
      velocity.copy(forward).multiplyScalar(speed);
      push = null;
      isCharging = false;
      takeOff(null);
    },
    /** one tick on the ground or toward it: gathering and pushing off */
    step(dt: number, forward: Vector3, speed: number, sprint: boolean): void {
      isSprinting = sprint;
      absorber.step(dt);
      if (isCharging) power = Math.min(1, power + dt / jump.chargeTime);
      // a short press crouches less
      coil = isCharging ? Math.max(coil, 1 - (1 - power) ** 2) : Math.max(0, coil - dt / jump.pushTime);
      spread += ((isAirborne ? 1 : 0) - spread) * Math.min(1, 10 * dt);
      if (push === null || (push -= dt) > 0) return;
      push = null;
      const share = power;
      power = 0;
      const route = aimed && plan(aimed.point, aimed.normal, share, speed);
      if (route) {
        girdle.forward.set(route.velocity.x, 0, route.velocity.z).normalize();
        takeOff(route);
        return;
      }
      // nothing in reach: a leap ahead as far as it carries
      velocity.copy(forward).multiplyScalar(speed + most(share) * (speed > 1 ? 0.15 : 0.4)).addScaledVector(UP, most(share) * 0.65);
      takeOff(null);
    },
    /** one tick in the air; returns the speed along the ground once it has landed, else null */
    fly(dt: number, speed: number): number | null {
      time += dt;
      before.copy(girdle.point);
      if (path) {
        jumpPathPoint(path, Math.min(time, path.duration), girdle.point);
        tuck(dt, MathUtils.smoothstep(time, path.duration - jump.reachTime, path.duration));
        if (time < path.duration) return null;
        const arrival = path.velocity.clone().setY(path.velocity.y - GRAVITY * path.duration);
        const level = Math.hypot(arrival.x, arrival.z);
        // onto what was aimed at it comes to a stand, unless it came running
        return land(girdle.point.y - height, arrival, Math.min(level, speed));
      }
      velocity.y -= GRAVITY * dt;
      girdle.point.addScaledVector(velocity, dt);
      // what stands in the way takes the speed along the ground
      if (surface.cast(before, goal.copy(girdle.point).addScaledVector(girdle.forward, 0.25), hit)) {
        girdle.point.x = before.x;
        girdle.point.z = before.z;
        hurt(Math.hypot(velocity.x, velocity.z));
        velocity.x = velocity.z = 0;
      }
      const ground = surface.groundBelow(girdle.point, 0.3, height + 1);
      const above = ground === null ? Infinity : girdle.point.y - ground - height;
      tuck(dt, velocity.y < 0 ? 1 - MathUtils.smoothstep(above, 0, jump.reachHeight) : 0);
      if (ground === null || velocity.y > 0 || above > 0) return null;
      hurt(-velocity.y);
      return land(ground, velocity, speed);
    },
    /** of the hips from where the legs carry them, as a landing is taken up */
    offset(out: Vector3): Vector3 {
      return absorber.offset(out);
    },
    shift(x: number, z: number): void {
      for (const point of [path?.from, aimed?.point]) {
        if (!point) continue;
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
