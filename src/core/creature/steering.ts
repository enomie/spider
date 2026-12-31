import { canHold } from '../balance';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { TICK } from '../../shared/constants';
import { REACTION } from '../gaze';
import { dampShare, signedAngle, WORLD_UP, RADIANS } from '../math';
import type { MoveInput } from '../move-input';
import { createHeadroom } from '../duck';
import { CLEARANCE, DUCK, FLOOR_UP, identity, still, type CreatureContext } from './context';
import type { Leg } from './legs';
import { onSurface, returnToWorld, turnToward } from '../control-frame';

/** how fast the body follows the surface under its feet, per second */
const ALIGN_RATE = 14;
/** how much closer the other side must be (cosine) before a sideways walker changes it */
const SIDE_MARGIN = 0.1;
/** the speed a limping creature loses steadily and in each lurch */
const LIMP = { steady: 0.2, lurch: 0.3 };
/** radians a point has to be off the heading before a standing creature turns to it, and where it stops */
const LOOK_START = 0.35;
const LOOK_STOP = 0.05;
/** a point closer than this to the lead body node, in stance heights, gives no direction */
const LOOK_NEAR = 2;
/** share of its clearance a ducked body gives up */
const DUCK_CLOSER = 0.75;
/** facing the view: how much faster it turns after it, and the share of its speed left backward */
const VIEW_TURN = 2;
const BACKWARD = 0.65;

export type Steering = ReturnType<typeof createSteering>;

/** Heading, movement along the surface and the body pose over the planted feet. */
export function createSteering(ctx: CreatureContext) {
  const { definition, movement, surface, position, up, forward, orientation, control, velocity, chain, legs, headLegs, travelAngle, chargeToward } = ctx;

  const leadWith = (side: number): void => {
    ctx.travelSide = side;
    const along = (leg: Leg) =>
      leg.rest.x * side * Math.sin(travelAngle) + (leg.rest.z - chain.offsets[leg.frame]!) * Math.cos(travelAngle);
    const middle = headLegs.reduce((sum, leg) => sum + along(leg), 0) / headLegs.length;
    for (const leg of legs) leg.isLeading = leg.isHeadLeg && along(leg) > middle + 1e-6;
  };

  leadWith(ctx.travelSide);

  const basis = new Matrix4();
  const side = new Vector3();
  const orient = (): void => {
    // keep forward in the surface plane
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    orientation.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, forward), up, forward));
  };

  const travelling = new Vector3();

  /** where the creature walks to when it goes ahead: its heading turned by the travel angle */
  const travelDirection = (): Vector3 => travelling.copy(forward).applyAxisAngle(up, ctx.travelSide * travelAngle);

  const facing = new Vector3();

  /** the heading with which `side` goes toward `direction` */
  const facingFor = (direction: Vector3, normal: Vector3, side: number): Vector3 =>
    facing.copy(direction).applyAxisAngle(normal, -side * travelAngle);

  /** the side that needs the smaller turn toward `direction` */
  const sideFor = (direction: Vector3, normal: Vector3): number => {
    const flat = direction.clone().addScaledVector(normal, -direction.dot(normal)).normalize();
    const current = facingFor(flat, normal, ctx.travelSide).dot(forward);
    return facingFor(flat, normal, -ctx.travelSide).dot(forward) > current + SIDE_MARGIN ? -ctx.travelSide : ctx.travelSide;
  };

  const wanted = new Vector3();
  const change = new Vector3();
  const before = new Vector3();

  const isBlockedAt = createHeadroom(surface);
  const spot = new Vector3();
  /** ducked this far it goes under things */
  const DOWN = 0.9;
  /** whether it would run its front into something it gets under only ducked */
  const isTooLow = (way: Vector3): boolean => {
    if (ctx.duck >= DOWN || up.y <= FLOOR_UP) return false;
    const front = definition.body[0]!.size[2] / 2;
    const braking = velocity.lengthSq() / (2 * movement.acceleration);
    const { low, high } = ctx.headroom;
    for (let far = front; far <= front + braking + definition.stanceHeight / 2; far += definition.stanceHeight / 8) {
      spot.copy(position).addScaledVector(up, -definition.stanceHeight).addScaledVector(way, far);
      if (isBlockedAt([spot], low, high)) return true;
    }
    return false;
  };

  /** how far the body keeps from surfaces; ducked, something over it comes closer */
  const clearance = (): number => definition.stanceHeight * CLEARANCE * (1 - DUCK_CLOSER * ctx.duck);

  const toward = new Vector3();
  const drive = (input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    onSurface(wanted, input, control, up).setLength(strength);
    if (!ctx.charge.isHeld) ctx.turnSpeed = 0;
    if (input.isFacingView && input.facing) {
      // it looks where the view does and goes any way from there, sideways walkers too
      onSurface(toward, input.facing, control, up);
      if (toward.lengthSq() > 0) {
        const turn = turnToward(forward, toward.normalize(), up, movement.turnRate * VIEW_TURN, TICK);
        forward.applyAxisAngle(up, turn);
        ctx.turnSpeed = turn / TICK;
        orient();
        if (wanted.dot(forward) < 0) wanted.multiplyScalar(BACKWARD);
      }
    } else if (strength > 0 && wanted.lengthSq() > 0) {
      const side = sideFor(wanted, up);
      if (side !== ctx.travelSide) leadWith(side);
      const heading = facingFor(wanted, up, ctx.travelSide);
      const turn = turnToward(forward, heading, up, movement.turnRate, TICK);
      forward.applyAxisAngle(up, turn);
      ctx.turnSpeed = turn / TICK;
      orient();
    }
    velocity.addScaledVector(up, -velocity.dot(up));
    if (strength > 0 && isTooLow(spot.copy(wanted).normalize().clone())) wanted.set(0, 0, 0);
    const pace = 1 - ctx.limp * (LIMP.steady + LIMP.lurch * (0.5 + 0.5 * Math.sin(2 * Math.PI * ctx.cycle)));
    change.copy(wanted).multiplyScalar(pace * (ctx.duck > 0 && ctx.isDucking ? movement.speed * DUCK.speed : ctx.isSprinting ? movement.sprintSpeed : movement.speed)).sub(velocity).clampLength(0, movement.acceleration * TICK);
    velocity.add(change);
    before.copy(position);
    position.addScaledVector(velocity, TICK);
    surface.keepOutside(before, position, clearance());
  };

  /** a creature charging without move input turns toward its aim */
  const aimInput = (): MoveInput => {
    if (chargeToward.lengthSq() > 0) {
      const wantedForward = chargeToward.clone().sub(position);
      wantedForward.addScaledVector(up, -wantedForward.dot(up));
      if (wantedForward.lengthSq() > 1e-4) {
        wantedForward.normalize();
        const side = sideFor(wantedForward, up);
        if (side !== ctx.travelSide) leadWith(side);
        wantedForward.copy(facingFor(wantedForward, up, ctx.travelSide));
        const turn = turnToward(forward, wantedForward, up, movement.turnRate, TICK);
        forward.applyAxisAngle(up, turn);
        ctx.turnSpeed = turn / TICK;
        orient();
      }
    }
    return still;
  };

  const lookWay = new Vector3();
  let lookWait = 0;

  /** a standing creature turns as a whole to what it looks at and steps around; sideways walkers use their eyes only */
  const turnToLook = (): void => {
    let angle = 0;
    if (ctx.lookAt && travelAngle === 0 && velocity.length() < 1e-3) {
      lookWay.subVectors(ctx.lookAt, position).addScaledVector(up, -lookWay.dot(up));
      if (lookWay.length() > definition.stanceHeight * LOOK_NEAR) {
        angle = signedAngle(forward, lookWay, up);
      }
    }
    lookWait = Math.abs(angle) > LOOK_START ? lookWait + TICK : 0;
    if (lookWait >= REACTION) ctx.isTurningToLook = true;
    if (Math.abs(angle) < LOOK_STOP) ctx.isTurningToLook = false;
    if (!ctx.isTurningToLook) return;
    const limit = movement.turnRate * RADIANS * TICK;
    const step = MathUtils.clamp(angle, -limit, limit);
    forward.applyAxisAngle(up, step);
    ctx.turnSpeed = step / TICK;
    orient();
  };

  const surfaceUp = new Vector3();
  const center = new Vector3();
  const tilt = new Quaternion();
  const cross = new Vector3();
  /** Body pose from the planted feet: up follows their surfaces, height stays at stance height above them. */
  const align = (): void => {
    surfaceUp.set(0, 0, 0);
    center.set(0, 0, 0);
    let planted = 0;
    for (const leg of headLegs) {
      if (leg.state.isSwinging) continue;
      // a foot on what the body cannot hold does not carry it
      if (leg.isOnGround && !canHold(ctx.balance, leg.plantedNormal.y)) continue;
      if (leg.isOnGround) {
        surfaceUp.add(leg.plantedNormal);
        center.add(leg.state.foot);
        planted++;
      } else if (leg.isLeading && !leg.hasGround) {
        // nothing under a leading leg: an outer edge, so tip over it
        surfaceUp.add(travelDirection());
      }
    }
    if (planted === 0 || surfaceUp.lengthSq() < 1e-6) return;
    center.divideScalar(planted);
    surfaceUp.normalize();
    const blend = dampShare(ALIGN_RATE, TICK);

    before.copy(up);
    tilt.setFromUnitVectors(before, surfaceUp);
    tilt.slerpQuaternions(identity, tilt.clone(), blend);
    up.applyQuaternion(tilt).normalize();
    forward.applyQuaternion(tilt);
    velocity.applyQuaternion(tilt);
    control.premultiply(tilt);
    returnToWorld(control, up, TICK);
    orient();

    const height = cross.subVectors(position, center).dot(up);
    before.copy(position);
    position.addScaledVector(up, (definition.stanceHeight - height) * blend);
    surface.keepOutside(before, position, clearance());
  };

  /** Turns the control frame so that "toward `heading`" keeps meaning the same after a change of surface. */
  const carryControl = (heading: Vector3): void => {
    if (up.y > FLOOR_UP) {
      control.identity();
      return;
    }
    const flat = new Vector3(heading.x, 0, heading.z);
    if (flat.lengthSq() < 1e-6) return;
    flat.normalize();
    const world = new Matrix4().makeBasis(new Vector3().crossVectors(WORLD_UP, flat), WORLD_UP, flat);
    const ahead = travelDirection();
    const body = new Matrix4().makeBasis(new Vector3().crossVectors(up, ahead), up, ahead);
    control.setFromRotationMatrix(body.multiply(world.transpose()));
  };

  return { leadWith, orient, travelDirection, sideFor, drive, aimInput, turnToLook, align, carryControl };
}
