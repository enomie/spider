/**
 * Jumping, falling and landing of one that walks upright: it crouches as it gathers itself, pushes off the limbs it stands on, its hips fly a jump path or
 * fall, the feet are drawn up and reach down again, and the legs take up the landing.
 */
import { MathUtils, Vector3 } from 'three';
import { createAbsorber } from '../absorber';
import { jumpPathPoint, planJumpPath, type JumpPath, chargedSpeed } from '../jump';
import type { Surface } from '../surface';
import { GRAVITY } from '../../shared/constants';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import { dampShare } from '../math';
import { createCharge } from '../charge';
import { createImpact } from '../impact';
import { findPushLimbs, pushShare } from '../push-off';
import { findArrivedLimbs } from '../touch-down';

const UP = new Vector3(0, 1, 0);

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
  const charge = createCharge(jump.chargeTime);
  let isSprinting = false;
  /** how far it is gathered, 0..1 */
  let coil = 0;
  /** the key is let go and the jump waits for a limb to push with */
  let isPending = false;
  /** the feet that pushed off last */
  let pushing: readonly number[] = [];
  /** the feet that came down first at the last landing */
  let arrived: readonly number[] = [];
  let aimed: { point: Vector3; normal: Vector3 } | null = null;
  let isAirborne = false;
  let path: JumpPath | null = null;
  let time = 0;
  let spread = 0;
  const velocity = new Vector3();
  /** a fall or a leap with no aim ended harder than it can take */
  const impact = createImpact(jump.limpSpeed);
  const goal = new Vector3();
  const side = new Vector3();
  const hit = new Vector3();
  const before = new Vector3();

  const most = (share: number) => chargedSpeed(isSprinting ? jump.sprintSpeed : jump.speed, share);

  const plan = (point: Vector3, normal: Vector3, full: number, speed: number): JumpPath | null => {
    if (normal.y < Math.cos(HUMANOID_MOTION.steepest * (Math.PI / 180))) return null;
    return planJumpPath(surface, girdle.point, goal.copy(point).addScaledVector(UP, height), full + speed, jump.clearance);
  };

  /** the feet as they go through the air: `reach` 0 drawn up, 1 down where they will stand */
  const tuck = (dt: number, reach: number): void => {
    side.crossVectors(UP, girdle.forward);
    const share = Math.max(dampShare(jump.tuck, dt), reach ** 3);
    const isLone = pushing.length === 1;
    footwork.feet.forEach((foot, i) => {
      const { rest } = foot.definition;
      const isFree = isLone && !pushing.includes(i);
      // the free leg reaches for the ground first, the one that pushed follows
      const own = isLone && !isFree ? reach * jump.trailingReach : reach;
      // the free leg swings on with the body, the one that pushed trails
      const drawn = !isLone ? -0.12 : isFree ? 0.15 : -0.25;
      if (isFree || (isLone && reach > 0)) foot.point.add(goal.subVectors(girdle.point, before));
      goal.copy(girdle.point)
        .addScaledVector(side, rest.x)
        .addScaledVector(girdle.forward, MathUtils.lerp(drawn, rest.z, own))
        .addScaledVector(UP, -MathUtils.lerp(jump.drawn * height, height - rest.height, own));
      foot.point.lerp(goal, isLone && !isFree ? dampShare(jump.tuck, dt) : share);
      foot.normal.copy(UP);
      foot.isSwinging = true;
    });
  };

  const takeOff = (route: JumpPath | null): void => {
    path = route;
    time = 0;
    before.copy(girdle.point);
    isPending = false;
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
    const gaps = footwork.feet.map(({ point, definition }) => point.y - ground - definition.rest.height);
    arrived = findArrivedLimbs(gaps, jump.touchReach);
    return kept;
  };

  return {
    /** whether it has hit something hard enough to go limp since last asked */
    takeImpact: (): boolean => impact.take(),
    /** the feet that came down first at the last landing; the others have yet to */
    get arrived() {
      return arrived;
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
      if (!isAirborne && !isPending) charge.start();
    },
    cancel(): void {
      charge.cancel();
      isPending = false;
    },
    canJump(point: Vector3, normal: Vector3, speed: number): boolean {
      // on the move one leg may be all there is to push with
      const isMoving = speed > 0.05 || footwork.feet.some((foot) => foot.isSwinging);
      const full = most(charge.isHeld ? charge.power : 1) * (isMoving ? jump.lonePush : 1);
      return !isAirborne && plan(point, normal, full, speed) !== null;
    },
    release(target: { point: Vector3; normal: Vector3 } | null): void {
      if (!charge.isHeld) return;
      charge.letGo();
      aimed = target && { point: target.point.clone(), normal: target.normal.clone() };
      isPending = true;
    },
    /** whether it flies on its own way, not aimed, toward `forward` */
    isFlyingAt(forward: Vector3): boolean {
      return isAirborne && path === null && velocity.dot(forward) > 0.5;
    },
    /** something else holds it: the flight is over */
    stop(): void {
      isAirborne = false;
      isPending = false;
      absorber.release();
    },
    /** walked off where there is nothing to step down to */
    fall(forward: Vector3, speed: number): void {
      velocity.copy(forward).multiplyScalar(speed);
      charge.cancel();
      pushing = [];
      takeOff(null);
    },
    /** one tick on the ground or toward it: gathering and pushing off */
    step(dt: number, forward: Vector3, speed: number, sprint: boolean): void {
      isSprinting = sprint;
      absorber.step(dt);
      charge.step(dt);
      // a short press crouches less; after the push off the legs stretch
      coil = charge.isHeld ? Math.max(coil, 1 - (1 - charge.power) ** 2) : isPending ? coil : Math.max(0, coil - dt / jump.stretchTime);
      spread += ((isAirborne ? 1 : 0) - spread) * Math.min(1, 10 * dt);
      if (!isPending) return;
      const limbs = footwork.feet.map(({ point, isSwinging, definition }) => ({
        isFront: definition.isFront,
        isSwinging,
        ahead: goal.subVectors(point, girdle.point).dot(forward) - definition.rest.z,
      }));
      pushing = findPushLimbs(limbs, jump.trail);
      if (pushing.length === 0) return;
      // let go since: what was built up is kept until the feet leave the ground
      const full = most(charge.take()) * pushShare(pushing.length, limbs.length, jump.lonePush);
      const route = aimed && plan(aimed.point, aimed.normal, full, speed);
      if (route) {
        girdle.forward.set(route.velocity.x, 0, route.velocity.z).normalize();
        takeOff(route);
        return;
      }
      // nothing in reach: a leap ahead as far as it carries
      // the faster it already goes, the less its legs can add ahead
      const added = full * 0.4 * Math.max(0, 1 - speed / full);
      velocity.copy(forward).multiplyScalar(speed + added).addScaledVector(UP, full * 0.65);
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
        impact.hit(Math.hypot(velocity.x, velocity.z));
        velocity.x = velocity.z = 0;
      }
      const ground = surface.groundBelow(girdle.point, 0.3, height + 1);
      const above = ground === null ? Infinity : girdle.point.y - ground - height;
      tuck(dt, velocity.y < 0 ? 1 - MathUtils.smoothstep(above, 0, jump.reachHeight) : 0);
      if (ground === null || velocity.y > 0 || above > 0) return null;
      impact.hit(-velocity.y);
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
