import { Quaternion, Vector3 } from 'three';
import type { CreatureContext } from './context';
import type { Leg } from './legs';
import { findFoothold, type Limb } from '../step-planner';

/** how far from where it belongs a foothold still supports a landing, in leg lengths */
const NEAR_PLACE = 0.6;

export type Probe = ReturnType<typeof createProbe>;

/** Hands the limbs of a creature to the step planner. */
export function createProbe(ctx: CreatureContext) {
  const { definition, surface, up, orientation, velocity, chain, legs } = ctx;
  const reach = new Vector3();
  const travel = new Vector3();
  /** the limb of a leg `ahead` seconds from now at the current movement, looking `shift` seconds of travel further */
  const limbOf = (leg: Leg, ahead: number, shift: number): Limb => {
    const node = chain.nodes[leg.frame]!;
    const { limb } = leg;
    if (leg.frame === 0) {
      limb.frame.setFromAxisAngle(up, ctx.turnSpeed * ahead).multiply(orientation);
      travel.copy(velocity);
    } else {
      // a bending node moves along its own forward, as fast as the head
      limb.frame.copy(node.orientation);
      travel.set(0, 0, 1).applyQuaternion(limb.frame).multiplyScalar(velocity.length());
    }
    limb.up.copy(node.up);
    limb.body.copy(node.position).addScaledVector(travel, ahead);
    limb.home.copy(leg.rest).applyQuaternion(limb.frame).add(limb.body);
    limb.place.copy(limb.home).addScaledVector(travel, shift);
    limb.joint.copy(leg.anchor).applyQuaternion(limb.frame).add(limb.body);
    return limb;
  };
  /** looks for the ground under the rest point of a leg */
  const probe = (leg: Leg): void => {
    leg.hasGround = findFoothold(surface, limbOf(leg, 0, 0), leg.foothold, leg.footholdNormal);
  };
  const landingBody = new Vector3();
  const spot = new Vector3();
  const spotNormal = new Vector3();
  /** looks for footholds around a landing at `point`; returns how many legs find one */
  const findLandingFeet = (point: Vector3, normal: Vector3, frame: Quaternion): number => {
    landingBody.copy(point).addScaledVector(normal, definition.stanceHeight);
    return legs.filter((leg) => {
      const behind = leg.frame === 0 ? 0 : chain.offsets[leg.frame]!;
      const { limb } = leg;
      limb.frame.copy(frame);
      limb.up.copy(normal);
      limb.body.set(0, 0, -behind).applyQuaternion(frame).add(landingBody);
      limb.home.copy(limb.place.copy(reach.copy(leg.rest).applyQuaternion(frame).add(limb.body)));
      limb.joint.copy(leg.anchor).applyQuaternion(frame).add(limb.body);
      // support is ground about where the foot belongs: all legs reaching for one small spot is none
      return findFoothold(surface, limb, spot, spotNormal) && spot.distanceTo(limb.place) < limb.length * NEAR_PLACE;
    }).length;
  };

  return { limbOf, probe, findLandingFeet };
}
