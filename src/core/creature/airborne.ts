import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { airbornePose, liftBlend } from '../jump-pose';
import { chargedSpeed } from '../jump';
import { CROUCH_DEPTH, HARD_LANDING, type CreatureContext } from './context';
import { holdFoot, unrest } from './legs';
import type { Probe } from './probe';

/** speed away from the surface when letting go */
const PUSH_OFF = 1.5;
/** speed of the push off into flight, as a share of the jump speed */
const TAKE_OFF = 0.75;
/** seconds to the deepest point of a soft and a hard landing, at most */
const ABSORB_TIME = [0.04, 0.09] as const;
/** seconds before touch down in which the legs reach for their footholds */
export const PREPARE_TIME = 0.22;
/** share of that time after which the leading legs are down; the others follow */
const LEADING_REACH = 0.75;

export type Airborne = ReturnType<typeof createAirborne>;

/** Leaving the surface, the legs in the air, and holding a surface again. */
export function createAirborne(ctx: CreatureContext, prober: Probe) {
  const { definition, movement, scale, pace, up, forward, control, velocity, chain, legs, absorber, travelAngle, takeOffFeet, landingFeet, plannedFor } = ctx;
  const { findLandingFeet } = prober;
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

  const takeToAir = (): void => {
    ctx.landing = null;
    for (const leg of legs) leg.isRaised = leg.isLate = false;
    ctx.mode = 'airborne';
    ctx.airTime = 0;
    ctx.turnSpeed = 0;
    ctx.isCharging = false;
    ctx.power = 0;
    absorber.release();
    ctx.hasLandingFeet = false;
    legs.forEach((leg, i) => takeOffFeet[i]!.copy(leg.state.foot));
    for (const leg of legs) {
      leg.state.isSwinging = true;
      leg.isOnGround = false;
    }
  };

  const turned = new Quaternion();

  /** off the surface, or out of the air: either way it falls from the pose it has */
  const letGo = (): void => {
    if (ctx.mode === 'airborne') return;
    if (ctx.mode === 'attached') velocity.addScaledVector(up, PUSH_OFF * pace);
    ctx.jumpPath = null;
    takeToAir();
  };

  /** holds the surface again; feet that reached their foothold stay there, `speed` is the impact along the normal */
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
    legs.forEach((leg, i) => {
      const planned = landingFeet[i]!;
      // a leg of a node that is still coming down stays with it and steps down when it arrives
      const isRaised = chain.isLowering(leg.frame);
      if (isRaised) {
        const node = chain.nodes[leg.frame]!;
        leg.liftoff.subVectors(leg.state.foot, node.position).applyQuaternion(turned.copy(node.orientation).invert()).sub(leg.rest);
      }
      if (!isRaised && ctx.hasLandingFeet && planned.hasGround) {
        leg.foothold.copy(planned.point);
        leg.normal.copy(planned.normal);
        leg.hasGround = true;
        leg.state.foot.copy(planned.point);
        leg.plantedNormal.copy(planned.normal);
      }
      // a leg without foothold is not on the ground: it follows the body until it steps
      leg.isOnGround = !isRaised && ctx.hasLandingFeet && planned.hasGround;
      leg.state.isSwinging = false;
      leg.isRaised = isRaised;
      holdFoot(chain, leg);
    });
  };

  const level = new Vector3();
  const tucked = new Vector3();

  /** legs stretch from the jump pose to their footholds; `left` seconds remain until touch down */
  const poseLegs = (progress: number, left: number): void => {
    const lifted = liftBlend(ctx.airTime);
    const prepared = MathUtils.clamp(1 - left / PREPARE_TIME, 0, 1);
    legs.forEach((leg, i) => {
      const node = chain.nodes[leg.frame]!;
      airbornePose(leg.rest, ctx.airTime, progress, tucked, scale).applyQuaternion(node.orientation).add(node.position);
      leg.state.foot.lerpVectors(takeOffFeet[i]!, tucked, lifted);
      const planned = landingFeet[i]!;
      if (leg.frame === 0 && ctx.hasLandingFeet && planned.hasGround) {
        leg.state.foot.lerp(planned.point, MathUtils.smoothstep(prepared, 0, leg.isLeading ? LEADING_REACH : 1));
      }
    });
  };

  /** footholds for the landing, searched once and again if the landing spot moves */
  const prepare = (point: Vector3, normal: Vector3, frame: Quaternion): void => {
    if (ctx.hasLandingFeet && plannedFor.distanceTo(point) < definition.stanceHeight / 2) return;
    plannedFor.copy(point);
    findLandingFeet(point, normal, frame);
    ctx.hasLandingFeet = true;
  };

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

  return { frameOn, landingOn, takeToAir, letGo, land, poseLegs, prepare, takeFlight, jumpSpeed };
}
