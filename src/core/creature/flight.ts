import { MathUtils, Quaternion, Vector3 } from 'three';
import { TICK } from '../../shared/constants';
import { planApproach, type Approach } from '../approach';
import { canHold } from '../balance';
import { dampShare } from '../math';
import type { MoveInput } from '../move-input';
import { PREPARE_TIME, type Airborne } from './airborne';
import { CLEARANCE, FLOOR_UP, forwardAxis, HARD_LANDING, leftAxis, RIGHTING_RATE, worldUp, type CreatureContext } from './context';
import type { Probe } from './probe';
import type { Steering } from './steering';

/** seconds before touch down from flight in which the body turns to the surface */
const TURN_TIME = 0.5;
/** a fall never turns faster toward its landing than over this many seconds */
export const MIN_TURN_TIME = 0.1;
/** flying this much into a surface (cosine) lands on it; flatter, it slides along */
const INTO = 0.6;
/** how far ahead a surface offers itself for landing: stance heights, and seconds of flight */
const OFFER = { heights: 3, seconds: 0.2 };
/** seconds after take-off, and between two tries, before a landing is looked for */
const RETRY = 0.25;
/** share of the legs that must find a foothold, or a jump target is refused */
export const SUPPORT = 0.5;

export type Flight = ReturnType<typeof createFlight>;

/** Flying, and the approach that lands on a surface from the air. */
export function createFlight(ctx: CreatureContext, prober: Probe, steering: Steering, air: Airborne) {
  const { definition, pace, surface, senses, position, up, forward, orientation, velocity, chain, legs, perception, flyStep, takeOff, touchDown, landingUp, landingForward, landingSpot, landingFrame, rearing } = ctx;
  const { orient, leadWith, sideFor, carryControl } = steering;
  const { findLandingFeet } = prober;
  const { frameOn, landingOn, prepare, poseLegs, land } = air;
  const course = new Vector3();

  /** the approach onto a surface point, if the legs find footholds there and the way is clear */
  const planLanding = (point: Vector3, normal: Vector3): Approach | null => {
    const flying = definition.flying;
    const surfaceNormal = normal.clone().normalize();
    if (!flying || !canHold(ctx.balance, surfaceNormal.y)) return null;
    const target = point.clone().addScaledVector(surfaceNormal, definition.stanceHeight);
    course.set(point.x - position.x, 0, point.z - position.z);
    if (course.lengthSq() < definition.stanceHeight ** 2) course.copy(forward);
    course.normalize();
    // head up on a wall; onto a ceiling the front legs catch first and the body swings up, facing back
    const ahead = surfaceNormal.y < -FLOOR_UP / 2 ? course.clone().negate() : Math.abs(surfaceNormal.y) < FLOOR_UP / 2 ? worldUp : course;
    ctx.hasLandingFeet = false;
    const side = sideFor(ahead, surfaceNormal);
    if (findLandingFeet(point, surfaceNormal, landingOn(surfaceNormal, ahead, side, landingFrame)) < legs.length * SUPPORT) return null;
    const clearance = definition.stanceHeight * CLEARANCE;
    return planApproach(surface, position, target, surfaceNormal, velocity.length(), flying.speed, clearance, flying.landingImpact);
  };

  const startLanding = (point: Vector3, normal: Vector3): boolean => {
    const path = planLanding(point, normal);
    if (!path) return false;
    landingUp.copy(normal).normalize();
    landingSpot.copy(point);
    ctx.isCeiling = landingUp.y < -FLOOR_UP / 2;
    leadWith(sideFor(ctx.isCeiling ? course.clone().negate() : course, landingUp));
    touchDown.copy(landingFrame);
    landingForward.set(0, 0, 1).applyQuaternion(touchDown);
    frameOn(course.clone().negate(), worldUp, rearing);
    takeOff.copy(orientation);
    ctx.landing = { path, course: course.clone(), time: 0, isArmed: !ctx.isSteered };
    return true;
  };

  let tried = 0;
  const offered = new Vector3();
  const offeredNormal = new Vector3();
  const flownInto = new Vector3();

  /** lands where it is flown to, if that surface can be landed on */
  const landWhereFlown = (wanted: Vector3): void => {
    if (ctx.airTime < RETRY || ctx.age - tried < RETRY || wanted.lengthSq() < 0.25) return;
    flownInto.copy(wanted).normalize();
    const reach = definition.stanceHeight * OFFER.heights + velocity.length() * OFFER.seconds;
    offered.copy(position).addScaledVector(flownInto, reach);
    if (!surface.cast(position, offered, offered, offeredNormal) || -flownInto.dot(offeredNormal) < INTO) return;
    tried = ctx.age;
    startLanding(offered, offeredNormal);
  };

  const before = new Vector3();
  const offset = new Vector3();
  const wantedWay = new Vector3();
  const facingWay = new Vector3();
  const leaning = new Quaternion();
  const aloft = new Quaternion();
  const upright = new Quaternion();

  /** one step of the approach: onto the path, turning to the surface, the legs reaching out */
  const approach = (state: NonNullable<typeof ctx.landing>): void => {
    state.time += TICK;
    const { path, time } = state;
    const left = Math.max(0, path.duration - time);
    const ahead = senses.predictImpact((later, out) => path.at(time + later, out), left);
    if (ahead && ahead.time < left - MIN_TURN_TIME && ahead.point.distanceTo(landingSpot) > definition.stanceHeight * 2) {
      // something got into the way: stop and hover
      ctx.landing = null;
      velocity.set(0, 0, 0);
      return;
    }
    before.copy(position);
    path.at(time, position);
    velocity.subVectors(position, before).divideScalar(TICK);
    if (left > TURN_TIME) {
      frameOn(worldUp, state.course, upright);
      orientation.slerp(upright, dampShare(RIGHTING_RATE, TICK));
    } else if (ctx.isCeiling && left > TURN_TIME / 2) {
      orientation.slerp(rearing, Math.min(1, TICK / (left - TURN_TIME / 2 + TICK)));
    } else {
      orientation.slerp(touchDown, Math.min(1, TICK / (left + TICK)));
    }
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
    chain.follow(TICK);
    if (left <= PREPARE_TIME) prepare(landingSpot, landingUp, touchDown);
    poseLegs(0, left);
    if (left > 0) return;
    ctx.landing = null;
    up.copy(landingUp);
    forward.copy(landingForward);
    orient();
    land(Math.max(path.touchSpeed, (definition.flying!.landingImpact ?? 0) * HARD_LANDING * pace), offset.set(0, 0, 0));
    carryControl(state.course);
  };

  const hover = (input: MoveInput): void => {
    ctx.airTime += TICK;
    const isKeyed = input.x !== 0 || input.z !== 0;
    if (ctx.landing) {
      // a key already held when the landing began does not break it off
      if (!isKeyed) ctx.landing.isArmed = true;
      if (!isKeyed || !ctx.landing.isArmed) {
        approach(ctx.landing);
        perception.body.distance = surface.distanceTo(position);
        return;
      }
      ctx.landing = null;
    }
    const climb = MathUtils.clamp(input.y ?? 0, -1, 1);
    wantedWay.set(input.x, climb, input.z).clampLength(0, 1);
    // the heading of the body may still point up or down after an approach that was broken off
    forward.y = 0;
    if (forward.lengthSq() < 1e-4) forward.set(0, 0, 1).applyQuaternion(orientation).setY(0);
    forward.normalize();
    if (input.facing) facingWay.set(input.facing.x, 0, input.facing.z);
    else facingWay.set(0, 0, 0);
    const { pitch, roll, isGliding: glides } = flyStep!({ position, velocity, forward }, wantedWay, input.isSprinting ?? false, TICK, facingWay);
    ctx.isGliding = glides;
    frameOn(worldUp, forward, aloft);
    // a negative turn about the left axis lifts the nose, a negative one about forward lowers the left side
    aloft.multiply(leaning.setFromAxisAngle(leftAxis, -pitch)).multiply(leaning.setFromAxisAngle(forwardAxis, -roll));
    orientation.slerp(aloft, dampShare(RIGHTING_RATE, TICK));
    up.set(0, 1, 0).applyQuaternion(orientation);
    chain.follow(TICK);
    poseLegs(0, Infinity);
    for (const foot of perception.feet) foot.isTouching = false;
    perception.ahead = perception.impact = null;
    perception.body.distance = surface.distanceTo(position);
    landWhereFlown(wantedWay);
  };

  return { planLanding, startLanding, hover };
}
