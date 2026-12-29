import { Quaternion, Vector3 } from 'three';
import type { CreatureContext } from './context';
import type { Leg } from './legs';

export type Probe = ReturnType<typeof createProbe>;

/** Looks for footholds. `turned` and `anchor` hold what the latest probe left in them, and stepping reads them. */
export function createProbe(ctx: CreatureContext) {
  const { definition, surface, up, orientation, velocity, chain, legs, landingFeet } = ctx;
  const turned = new Quaternion();
  const reach = new Vector3();
  const mount = new Vector3();
  const anchor = new Vector3();
  const travel = new Vector3();
  /**
   * Looks for ground around the rest point of a leg, `ahead` seconds from now at the current movement. Writes the rest
   * point into `rest` and the ground into `leg.foothold`; without ground the foothold is the rest point.
   */
  const probe = (leg: Leg, ahead: number, rest: Vector3, shift: number): void => {
    const node = chain.nodes[leg.frame]!;
    if (leg.frame === 0) {
      turned.setFromAxisAngle(up, ctx.turnSpeed * ahead).multiply(orientation);
      travel.copy(velocity);
    } else {
      // a bending node moves along its own forward, as fast as the head
      turned.copy(node.orientation);
      travel.set(0, 0, 1).applyQuaternion(turned).multiplyScalar(velocity.length());
    }
    mount.copy(node.position).addScaledVector(travel, ahead);
    rest.copy(leg.rest).applyQuaternion(turned).add(mount);
    reach.copy(rest).addScaledVector(travel, shift).sub(mount);
    anchor.copy(leg.anchor).applyQuaternion(turned).add(mount);
    leg.hasGround = surface.findFoothold(
      mount, node.up, reach, definition.stanceHeight, anchor, leg.span, leg.foothold, leg.normal,
    );
    if (!leg.hasGround) {
      leg.foothold.copy(mount).add(reach);
      leg.normal.copy(node.up);
    }
  };
  const landingBody = new Vector3();
  const landingMount = new Vector3();
  /** looks for the footholds around a landing at `point`; returns how many legs find one */
  const findLandingFeet = (point: Vector3, normal: Vector3, frame: Quaternion): number => {
    landingBody.copy(point).addScaledVector(normal, definition.stanceHeight);
    return legs.filter((leg, i) => {
      const foot = landingFeet[i]!;
      const behind = leg.frame === 0 ? 0 : chain.offsets[leg.frame]!;
      landingMount.set(0, 0, -behind).applyQuaternion(frame).add(landingBody);
      reach.copy(leg.rest).applyQuaternion(frame);
      anchor.copy(leg.anchor).applyQuaternion(frame).add(landingMount);
      foot.hasGround = surface.findFoothold(
        landingMount, normal, reach, definition.stanceHeight, anchor, leg.span, foot.point, foot.normal,
      );
      return foot.hasGround;
    }).length;
  };

  return { probe, findLandingFeet, turned, anchor };
}
