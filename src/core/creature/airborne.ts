import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { TICK } from '../../shared/constants';
import { cadenceFor } from '../gait';
import { liftFoot, swingFoot } from '../step-planner';
import { findPushLimbs } from '../push-off';
import { cycleAtTouchDown, findArrivedLimbs } from '../touch-down';
import { chargedSpeed } from '../jump';
import { CROUCH_DEPTH, HARD_LANDING, type CreatureContext } from './context';
import { holdFoot, unrest, type Leg } from './legs';
import type { Probe } from './probe';
import { FOOT_SPEED, SETTLE_DISTANCE } from './stepping';

/** speed away from the surface when letting go */
const PUSH_OFF = 1.5;
/** speed of the push off into flight, as a share of the jump speed */
const TAKE_OFF = 0.75;
/** seconds to the deepest point of a soft and a hard landing, at most */
const ABSORB_TIME = [0.04, 0.09] as const;
/** seconds before touch down in which the body turns to where it lands */
export const PREPARE_TIME = 0.22;

export type Airborne = ReturnType<typeof createAirborne>;

/** Leaving the surface, the legs in the air, and holding a surface again. */
export function createAirborne(ctx: CreatureContext, prober: Probe) {
  const { definition, movement, scale, pace, surface, up, forward, control, velocity, chain, legs, absorber, travelAngle } = ctx;
  const { limbOf } = prober;
  const basis = new Matrix4();
  const side = new Vector3();
  const heading = new Vector3();

  /** frame with `normal` as up, facing `travel` along the surface */
  const frameOn = (normal: Vector3, travel: Vector3, out: Quaternion): Quaternion => {
    heading.copy(travel).addScaledVector(normal, -travel.dot(normal));
    if (heading.lengthSq() < 1e-6) heading.copy(forward).addScaledVector(normal, -forward.dot(normal));
    if (heading.lengthSq() < 1e-6) heading.set(0, 0, 1).addScaledVector(normal, -normal.z);
    heading.normalize();
    return out.setFromRotationMatrix(basis.makeBasis(side.crossVectors(normal, heading), normal, heading));
  };

  const sideways = new Quaternion();

  /** frame of a landing: the side that leads keeps leading along `travel` */
  const landingOn = (normal: Vector3, travel: Vector3, side: number, out: Quaternion): Quaternion =>
    frameOn(normal, travel, out).premultiply(sideways.setFromAxisAngle(normal, -side * travelAngle));

  const inverse = new Quaternion();
  const anchor = new Vector3();

  /** starts an air swing of a leg from where the body holds it */
  const lift = (leg: Leg): void => {
    const limb = limbOf(leg, 0, 0);
    liftFoot(leg, ctx.walking.swingFraction / cadenceFor(ctx.walking, velocity.length()));
    leg.liftoff.subVectors(leg.state.foot, limb.home).applyQuaternion(inverse.copy(limb.frame).invert());
    leg.state.isSwinging = true;
    leg.isOnGround = false;
  };

  const takeToAir = (): void => {
    ctx.landing = null;
    ctx.mode = 'airborne';
    ctx.airTime = 0;
    ctx.turnSpeed = 0;
    ctx.isCharging = false;
    ctx.power = 0;
    absorber.release();
    // the planted limbs push; the others swing on
    const push = findPushLimbs(legs.map((leg) => ({
      isFront: leg.state.isFront, isSwinging: leg.state.isSwinging,
      ahead: anchor.copy(leg.state.foot).sub(limbOf(leg, 0, 0).home).dot(forward),
    })), definition.stanceHeight);
    legs.forEach((leg, i) => {
      if (!push.includes(i) && !leg.state.isSwinging) lift(leg);
      leg.isOnGround = false;
    });
  };

  /** one tick of the legs off the ground: a pushing leg stays until it is stretched, then the planner moves it */
  const moveLegs = (): void => {
    const cadence = cadenceFor(ctx.walking, velocity.length());
    for (const leg of legs) {
      if (!leg.state.isSwinging) {
        if (limbOf(leg, 0, 0).joint.distanceTo(leg.state.foot) <= leg.limb.length) continue;
        lift(leg);
      }
      swingFoot(surface, leg, leg.state.foot, (ahead, shift) => limbOf(leg, ahead, shift), {
        dt: TICK, cadence, stance: 0, stepHeight: ctx.walking.stepHeight,
        fastest: FOOT_SPEED * pace + 2 * velocity.length(), settle: SETTLE_DISTANCE * scale,
        isAwaited: false, isClearing: false,
      });
    }
  };


  /** off the surface, or out of the air: either way it falls from the pose it has */
  const letGo = (): void => {
    if (ctx.mode === 'airborne') return;
    if (ctx.mode === 'attached') velocity.addScaledVector(up, PUSH_OFF * pace);
    ctx.jumpPath = null;
    takeToAir();
  };

  /** holds the surface again, `speed` is the impact along the normal */
  const land = (speed: number, travel: Vector3): void => {
    ctx.mode = 'attached';
    const impact = Math.min(1, speed / (HARD_LANDING * pace));
    // the speed along the surface carries into running, as long as the creature is steered
    velocity.copy(travel).addScaledVector(up, -travel.dot(up));
    if (ctx.isSteered) velocity.clampLength(0, ctx.isSprinting ? movement.sprintSpeed : movement.speed);
    else velocity.set(0, 0, 0);
    // what it does not run on with, the legs take up
    const lost = travel.clone().sub(velocity);
    lost.addScaledVector(up, -speed - lost.dot(up));
    absorber.hit(lost, definition.stanceHeight * CROUCH_DEPTH, MathUtils.lerp(...ABSORB_TIME, impact));
    unrest(ctx);
    chain.lower();
    // the legs that have arrived stand where they are; the others swing on to their footholds
    const reach = SETTLE_DISTANCE * scale;
    const gaps = legs.map((leg) => surface.distanceTo(leg.state.foot));
    const arrived = findArrivedLimbs(gaps, reach);
    for (const i of arrived) {
      const leg = legs[i]!;
      if (gaps[i]! > reach) continue;
      leg.state.isSwinging = false;
      leg.isOnGround = true;
      holdFoot(chain, leg);
    }
    ctx.cycle = cycleAtTouchDown(ctx.cycle, legs[arrived[0]!]!.phase, ctx.walking.swingFraction);
  };

  const level = new Vector3();

  /** push off the surface as for a jump, then fly */
  const takeFlight = (share: number): void => {
    velocity.addScaledVector(up, jumpSpeed(share) * TAKE_OFF);
    ctx.jumpPath = null;
    takeToAir();
    ctx.mode = 'flying';
    control.identity();
    // the level heading: the one on the floor, on a wall the way up it
    level.set(forward.x, 0, forward.z);
    if (level.lengthSq() < 0.1) level.set(-up.x, 0, -up.z);
    forward.copy(level.normalize());
  };

  const jumpSpeed = (share: number): number => chargedSpeed(ctx.isSprinting ? movement.sprintJumpSpeed : movement.jumpSpeed, share) * ctx.balance.jump;

  return { frameOn, landingOn, takeToAir, letGo, land, moveLegs, takeFlight, jumpSpeed };
}
