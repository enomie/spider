import { MathUtils, Vector3 } from 'three';
import { GRAVITY, TICK } from '../../shared/constants';
import { canHold } from '../balance';
import { jumpPathPoint, planJumpPath, type JumpPath } from '../jump';
import { PREPARE_TIME, type Airborne } from './airborne';
import { CLEARANCE, type CreatureContext } from './context';
import { MIN_TURN_TIME, SUPPORT, type Flight } from './flight';
import type { Probe } from './probe';
import type { Steering } from './steering';

export type Jumping = ReturnType<typeof createJumping>;

/** Charging, planning and following a jump. */
export function createJumping(ctx: CreatureContext, prober: Probe, steering: Steering, air: Airborne, flight: Flight) {
  const { definition, surface, senses, position, up, forward, orientation, velocity, chain, legs, takeOff, touchDown, landingUp, landingForward, landingFrame } = ctx;
  const { orient, leadWith, travelDirection, sideFor, carryControl } = steering;
  const { findLandingFeet } = prober;
  const { landingOn, takeToAir, land, poseLegs, prepare, jumpSpeed } = air;
  const { startLanding } = flight;
  const heading = new Vector3();

  const planJump = (point: Vector3, normal: Vector3, share: number): JumpPath | null => {
    if (ctx.mode !== 'attached' || ctx.balance.isDowned || !canHold(ctx.balance, normal.clone().normalize().y)) return null;
    const target = point.clone().addScaledVector(normal, definition.stanceHeight);
    // the speed already made toward the target adds to the push of the legs
    const runUp = Math.max(0, velocity.dot(heading.subVectors(target, position).normalize()));
    const planned = planJumpPath(surface, position, target, jumpSpeed(share) + runUp, definition.stanceHeight * CLEARANCE);
    if (!planned) return null;
    const up = normal.clone().normalize();
    ctx.hasLandingFeet = false;
    const supported = findLandingFeet(point, up, landingOn(up, planned.velocity, sideFor(planned.velocity, up), landingFrame));
    return supported >= legs.length * SUPPORT ? planned : null;
  };

  const jump = (point: Vector3, normal: Vector3, share = 1): boolean => {
    if (ctx.mode === 'flying') return startLanding(point, normal);
    const planned = planJump(point, normal, share);
    if (!planned) return false;
    ctx.jumpPath = planned;
    takeOff.copy(orientation);
    landingUp.copy(normal).normalize();
    // lead with the same side along the direction of travel on the landing surface
    const side = sideFor(planned.velocity, landingUp);
    landingOn(landingUp, planned.velocity, side, touchDown);
    leadWith(side);
    landingForward.set(0, 0, 1).applyQuaternion(touchDown);
    takeToAir();
    return true;
  };

  const cancelCharge = (): void => {
    ctx.isCharging = false;
    ctx.power = 0;
  };

  const release = (target?: { point: Vector3; normal: Vector3 } | null): void => {
    if (!ctx.isCharging) return;
    const share = ctx.power;
    cancelCharge();
    if (target && jump(target.point, target.normal, share)) return;
    // not enough power for the target, or none aimed at: leap as far as it carries, and let the fall find the ground
    const toward = target ? target.point.clone().sub(position) : travelDirection().clone();
    toward.addScaledVector(up, -toward.dot(up));
    if (toward.lengthSq() < 1e-6) toward.copy(travelDirection());
    velocity.add(toward.normalize().add(up).setLength(jumpSpeed(share) * 0.75));
    ctx.jumpPath = null;
    takeToAir();
  };

  const touchPoint = new Vector3();

  /** follows the planned arc; false once something else is in the way */
  const followJumpPath = (planned: JumpPath): boolean => {
    const left = planned.duration - ctx.airTime;
    const target = jumpPathPoint(planned, planned.duration, touchPoint);
    const ahead = senses.predictImpact((time, out) => jumpPathPoint(planned, ctx.airTime + time, out), Math.max(0, left));
    if (ahead && ahead.time < left - MIN_TURN_TIME && ahead.point.distanceTo(target) > definition.stanceHeight * 2) {
      velocity.copy(planned.velocity);
      velocity.y -= GRAVITY * ctx.airTime;
      ctx.hasLandingFeet = false;
      return false;
    }
    const progress = Math.min(1, ctx.airTime / planned.duration);
    jumpPathPoint(planned, progress * planned.duration, position);
    orientation.slerpQuaternions(takeOff, touchDown, MathUtils.smoothstep(progress, 0, 1));
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
    chain.follow(TICK);
    if (left <= PREPARE_TIME) prepare(target.addScaledVector(landingUp, -definition.stanceHeight), landingUp, touchDown);
    poseLegs(progress, Math.max(0, left));
    if (progress === 1) {
      ctx.jumpPath = null;
      const arrival = planned.velocity.clone();
      arrival.y -= GRAVITY * planned.duration;
      forward.copy(landingForward);
      up.copy(landingUp);
      orient();
      land(Math.max(0, -arrival.dot(landingUp)), arrival);
      carryControl(planned.velocity);
    }
    return true;
  };

  return { planJump, jump, cancelCharge, release, followJumpPath };
}
