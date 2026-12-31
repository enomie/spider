import { Vector3 } from 'three';
import { GRAVITY, TICK } from '../../shared/constants';
import { turnAirBody } from '../air-body';
import { canHold } from '../balance';
import { findPushLimbs, pushShare, LONE_PUSH, TRAIL } from '../push-off';
import { jumpPathPoint, planJumpPath, leapVelocity, LEVEL_LEAP, type JumpPath } from '../jump';
import type { Airborne } from './airborne';
import { CLEARANCE, type CreatureContext } from './context';
import { MIN_TURN_TIME, SUPPORT, type Flight } from './flight';
import type { Probe } from './probe';
import type { Steering } from './steering';

export type Jumping = ReturnType<typeof createJumping>;

/** Charging, planning and following a jump. */
export function createJumping(ctx: CreatureContext, prober: Probe, steering: Steering, air: Airborne, flight: Flight) {
  const { definition, surface, senses, position, up, forward, orientation, velocity, chain, legs, touchDown, landingUp, landingForward, landingFrame } = ctx;
  const { leadWith, travelDirection, sideFor, carryControl } = steering;
  const { findLandingFeet, limbOf } = prober;
  const { landingOn, takeToAir, land, moveLegs, jumpSpeed } = air;
  const { startLanding } = flight;
  const heading = new Vector3();

  const planJump = (point: Vector3, normal: Vector3, share: number, strength = 1): JumpPath | null => {
    if (ctx.mode !== 'attached' || ctx.balance.isDowned || !canHold(ctx.balance, normal.clone().normalize().y)) return null;
    const target = point.clone().addScaledVector(normal, definition.stanceHeight);
    // the speed already made toward the target adds to the push of the legs
    const runUp = Math.max(0, velocity.dot(heading.subVectors(target, position).normalize()));
    const planned = planJumpPath(surface, position, target, jumpSpeed(share, strength) + runUp, definition.stanceHeight * CLEARANCE);
    if (!planned) return null;
    const up = normal.clone().normalize();
    const supported = findLandingFeet(point, up, landingOn(up, planned.velocity, sideFor(planned.velocity, up), landingFrame));
    return supported >= legs.length * SUPPORT ? planned : null;
  };

  const jump = (point: Vector3, normal: Vector3, share = 1, strength = 1): boolean => {
    if (ctx.mode === 'flying') return startLanding(point, normal);
    const planned = planJump(point, normal, share, strength);
    if (!planned) return false;
    ctx.jumpPath = planned;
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
    ctx.charge.cancel();
    ctx.pending = null;
  };

  const release = (target?: { point: Vector3; normal: Vector3 } | null): void => {
    if (!ctx.charge.isHeld) return;
    const share = ctx.charge.power;
    cancelCharge();
    ctx.pending = { share, target: target ? { point: target.point.clone(), normal: target.normal.clone() } : null };
    pushOff();
  };

  const spot = new Vector3();
  const leap = new Vector3();
  /** the planted limbs push; with none that can, it waits for the next footfall */
  const pushOff = (): void => {
    if (!ctx.pending) return;
    const limbs = legs.map((leg) => ({
      isFront: leg.state.isFront,
      isSwinging: leg.state.isSwinging,
      ahead: spot.subVectors(leg.state.foot, limbOf(leg, 0, 0).home).dot(forward),
    }));
    const pushing = findPushLimbs(limbs, (TRAIL * legs.reduce((sum, leg) => sum + leg.limb.length, 0)) / legs.length);
    if (pushing.length === 0) return;
    const { share, target } = ctx.pending;
    const strength = pushShare(pushing.length, limbs.length, LONE_PUSH);
    ctx.pending = null;
    if (target && jump(target.point, target.normal, share, strength)) return;
    // not enough power for the target, or none aimed at: leap as far as it carries, and let the fall find the ground
    const toward = target ? target.point.clone().sub(position) : travelDirection().clone();
    toward.addScaledVector(up, -toward.dot(up));
    if (toward.lengthSq() < 1e-6) toward.copy(travelDirection());
    velocity.add(leapVelocity(LEVEL_LEAP, toward.normalize(), up, 0, jumpSpeed(share, strength), leap));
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
      return false;
    }
    const progress = Math.min(1, ctx.airTime / planned.duration);
    jumpPathPoint(planned, progress * planned.duration, position);
    turnAirBody(orientation, ctx.spin, touchDown, left, TICK, ctx.airLimits);
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
    chain.follow(TICK);
    velocity.copy(planned.velocity).y -= GRAVITY * ctx.airTime;
    moveLegs();
    if (progress === 1) {
      ctx.jumpPath = null;
      const arrival = planned.velocity.clone();
      arrival.y -= GRAVITY * planned.duration;
      ctx.settling = touchDown;
      land(Math.max(0, -arrival.dot(landingUp)), arrival);
      carryControl(planned.velocity);
    }
    return true;
  };

  return { planJump, jump, cancelCharge, release, pushOff, followJumpPath };
}
