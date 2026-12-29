import { Quaternion, Vector3 } from 'three';
import { GRAVITY, TICK } from '../../shared/constants';
import { canHold } from '../balance';
import { jumpPathPoint } from '../jump';
import { dampShare } from '../math';
import { PREPARE_TIME, type Airborne } from './airborne';
import { CLEARANCE, identity, RIGHTING_RATE, worldUp, type CreatureContext } from './context';
import { MIN_TURN_TIME } from './flight';
import type { Jumping } from './jumping';
import type { Steering } from './steering';

/** how far a fall is followed to find the impact, seconds */
const FALL_HORIZON = 1.5;

/** The tick of a creature in the air: along its jump, or falling. */
export function createFalling(ctx: CreatureContext, steering: Steering, air: Airborne, jumping: Jumping) {
  const { definition, surface, senses, position, up, forward, orientation, velocity, chain, perception, impact, landingUp, landingFrame } = ctx;
  const { orient, travelDirection, carryControl } = steering;
  const { frameOn, land, poseLegs, prepare } = air;
  const { followJumpPath } = jumping;
  const before = new Vector3();
  const tilt = new Quaternion();
  const down = new Vector3();
  const touchPoint = new Vector3();
  const touchNormal = new Vector3();
  const nearNormal = new Vector3();

  const parabola = (time: number, out: Vector3): Vector3 => {
    out.copy(position).addScaledVector(velocity, time);
    out.y -= (GRAVITY * time * time) / 2;
    return out;
  };

  const turnToward = (frame: Quaternion, share: number): void => {
    orientation.slerp(frame, Math.min(1, share));
    up.set(0, 1, 0).applyQuaternion(orientation);
    forward.set(0, 0, 1).applyQuaternion(orientation);
  };

  const fall = (): void => {
    velocity.y -= GRAVITY * TICK;
    before.copy(position);
    position.addScaledVector(velocity, TICK);
    const height = definition.stanceHeight;
    const found = senses.predictImpact(parabola, FALL_HORIZON);
    let isNear = false;
    // what it cannot hold, it slides past
    const isPassed = found !== null && !canHold(ctx.balance, found.normal.y);
    if (found && !isPassed) {
      touchPoint.copy(found.point);
      touchNormal.copy(found.normal);
      isNear = true;
    }
    // a side hit: the body passes close to something its own path does not run into
    const distance = surface.awayFrom(position, nearNormal);
    if (distance !== null && canHold(ctx.balance, nearNormal.y) && distance <= height * CLEARANCE + velocity.length() * TICK) {
      touchNormal.copy(nearNormal);
      touchPoint.copy(position).addScaledVector(nearNormal, -distance);
      isNear = true;
    }
    // with a wall in the way of the probes, the floor beside it is looked for straight down
    if (!isNear && (isPassed || (distance !== null && !canHold(ctx.balance, nearNormal.y)))) {
      const ground = surface.groundBelow(position, height);
      if (ground !== null && position.y - ground <= height) {
        touchNormal.copy(worldUp);
        touchPoint.set(position.x, ground, position.z);
        isNear = true;
      }
    }
    let left = Infinity;
    // not the surface just left
    const approach = isNear ? -velocity.dot(touchNormal) : 0;
    if (approach > 0) {
      const above = down.subVectors(position, touchPoint).dot(touchNormal);
      left = Math.max(0, (above - height) / approach);
      frameOn(touchNormal, forward, landingFrame);
      if (left <= PREPARE_TIME) prepare(touchPoint, touchNormal, landingFrame);
    } else {
      ctx.hasLandingFeet = false;
    }
    if (left <= PREPARE_TIME) {
      turnToward(landingFrame, TICK / Math.max(left, MIN_TURN_TIME));
    } else {
      tilt.setFromUnitVectors(up, worldUp);
      tilt.slerpQuaternions(identity, tilt.clone(), dampShare(RIGHTING_RATE, TICK));
      up.applyQuaternion(tilt).normalize();
      forward.applyQuaternion(tilt);
      orient();
    }
    surface.keepOutside(before, position, height * CLEARANCE);
    chain.follow(TICK);
    poseLegs(0, left);
    if (left <= TICK) {
      // the body keeps its pose and the planted feet turn it the rest of the way
      impact.hit(approach);
      land(approach, velocity.clone());
      carryControl(travelDirection().clone());
    }
  };

  const fly = (): void => {
    ctx.airTime += TICK;
    if (ctx.jumpPath && followJumpPath(ctx.jumpPath)) return;
    ctx.jumpPath = null;
    fall();
  };

  /** where the current jump or fall ends */
  const foresee = (): void => {
    for (const foot of perception.feet) foot.isTouching = false;
    perception.ahead = null;
    perception.body.distance = surface.distanceTo(position);
    const planned = ctx.jumpPath;
    perception.impact = planned
      ? senses.predictImpact(
          (time, out) => jumpPathPoint(planned, ctx.airTime + time, out),
          planned.duration - ctx.airTime,
          jumpPathPoint(planned, planned.duration, new Vector3()).addScaledVector(landingUp, -definition.stanceHeight * 1.5),
        )
      : senses.predictImpact(parabola, FALL_HORIZON);
  };

  return { fly, foresee };
}
