import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { GRAVITY } from '../shared/constants';
import { createBodyChain, type Frame } from './body-chain';
import { cadenceFor, swingProgress } from './gait';
import { flightPoint, planFlight, type Flight } from './jump';
import { airbornePose, liftBlend } from './jump-pose';
import { solveLeg, type LegChain } from './leg-solver';
import { createSurface } from './surface';

export const TICK = 1 / 120;
/** longest frame that is simulated; anything longer is dropped instead of catching up */
const MAX_FRAME = 0.1;
/** a standing creature steps until every foot is this close to its foothold */
const SETTLE_DISTANCE = 0.08;
/** how fast the body follows the surface under its feet, per second */
const ALIGN_RATE = 14;
/** above this the creature counts as on the floor and the control frame returns to the world */
const FLOOR_UP = 0.95;
/** share of the stance height the body node keeps from any surface */
const CLEARANCE = 0.65;
/** how far above and below the wanted position the ground is searched at the start */
const SPAWN_SEARCH = 2;
/** with no surface this close to the body there is nothing to hold, in stance heights */
const DETACH = 3;
/** speed away from the surface when letting go */
const PUSH_OFF = 1.5;
/** how fast a falling creature turns its feet down, per second */
const RIGHTING_RATE = 6;
/** jump speed with no charge, as a share of the full one */
const MIN_POWER = 0.35;
/** how deep the body crouches at full charge, in stance heights */
const CROUCH_DEPTH = 0.6;
/** how far the nose lifts at full charge, radians */
const CROUCH_LEAN = 0.22;
/** how long the body takes to absorb a landing, seconds */
const ABSORB_TIME = 0.22;
/** impact speed that gives the deepest dip on landing */
const HARD_LANDING = 10;
/** leg pairs that decide where up is and how high the lead body node sits */
const HEAD_PAIRS = 4;

export interface LegPose {
  bodyNode: number;
  /** world positions from mount to foot */
  points: Vector3[];
  /** where the foot is meant to be; the last point follows it as far as the joint ranges allow */
  foot: Vector3;
  isSwinging: boolean;
}

export interface CreaturePose {
  /** body space to world: +z forward, +y away from the surface */
  orientation: Quaternion;
  bodyNodes: Vector3[];
  bodyOrientations: Quaternion[];
  legs: LegPose[];
}

/**
 * Wanted movement as if on the floor, in world x/z; length 0..1 sets the share of top speed. On walls and ceilings it
 * is carried along with the surface, so a held direction keeps going the same way.
 */
export interface MoveInput {
  x: number;
  z: number;
}

export interface Creature {
  readonly definition: CreatureDefinition;
  /** interpolated between ticks, for drawing */
  readonly pose: CreaturePose;
  update(dt: number, input?: MoveInput): void;
  readonly mode: CreatureMode;
  /** whether a jump onto this surface point is possible from here */
  /** uses the charged power while charging, else full power */
  canJump(point: Vector3, normal: Vector3): boolean;
  /** jumps onto a surface point; false if it cannot be reached or the creature is in the air */
  jump(point: Vector3, normal: Vector3, power?: number): boolean;
  /** lets go of the surface and falls */
  letGo(): void;
  /** starts or continues charging a jump; the creature stops and turns toward `toward` */
  charge(toward?: Vector3): void;
  /** jumps with the charged power: onto the target if the power suffices, else as far as it carries toward it */
  release(target?: { point: Vector3; normal: Vector3 } | null): void;
  cancelCharge(): void;
  /** 0..1 while charging, otherwise 0 */
  readonly power: number;
  /** the world moved its origin by (x, z): every position moves by the opposite */
  shift(x: number, z: number): void;
}

export type CreatureMode = 'attached' | 'airborne';

export interface CreatureOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: CreatureDefinition;
  position?: Vector3;
  heading?: number;
}

interface Leg {
  chain: LegChain;
  /** body node whose motion the leg follows: the head for rigid nodes */
  frame: number;
  /** rest point and mount relative to that frame */
  rest: Vector3;
  anchor: Vector3;
  isHeadLeg: boolean;
  /** ahead of the middle of the head legs */
  isLeading: boolean;
  /** longest distance from mount to foot */
  span: number;
  phase: number;
  angles: number[];
  /** foot position at liftoff, relative to the rest point, in body space */
  liftoff: Vector3;
  /** where the probe currently finds ground for this leg */
  foothold: Vector3;
  normal: Vector3;
  hasGround: boolean;
  isOnGround: boolean;
  /** surface direction under the planted foot */
  plantedNormal: Vector3;
  state: LegPose;
}

const createPose = (bodyCount: number, legs: readonly LegPose[]): CreaturePose => ({
  orientation: new Quaternion(),
  bodyNodes: Array.from({ length: bodyCount }, () => new Vector3()),
  bodyOrientations: Array.from({ length: bodyCount }, () => new Quaternion()),
  legs: legs.map((leg) => ({
    ...leg,
    foot: leg.foot.clone(),
    points: leg.points.map((point) => point.clone()),
  })),
});

/** Writes the blend of two poses into `out`. */
function blendPose(out: CreaturePose, from: CreaturePose, to: CreaturePose, t: number): void {
  out.orientation.slerpQuaternions(from.orientation, to.orientation, t);
  out.bodyNodes.forEach((node, i) => node.lerpVectors(from.bodyNodes[i]!, to.bodyNodes[i]!, t));
  out.bodyOrientations.forEach((q, i) => q.slerpQuaternions(from.bodyOrientations[i]!, to.bodyOrientations[i]!, t));
  out.legs.forEach((leg, i) => {
    const a = from.legs[i]!;
    const b = to.legs[i]!;
    // a blend that still contains part of a swing counts as swinging
    leg.isSwinging = a.isSwinging || b.isSwinging;
    leg.foot.lerpVectors(a.foot, b.foot, t);
    leg.points.forEach((point, j) => point.lerpVectors(a.points[j]!, b.points[j]!, t));
  });
}

function copyPose(out: CreaturePose, from: CreaturePose): void {
  blendPose(out, from, from, 0);
}

export function createCreature(options: CreatureOptions): Creature {
  const { rapier, world, definition } = options;
  const problems = validateDefinition(definition);
  if (problems.length > 0) throw new Error(`Invalid creature definition: ${problems.join('; ')}`);
  const { gait, movement } = definition;

  const surface = createSurface(rapier, world);
  /** the body origin: the lead body node, stance height above the surface */
  const position = options.position?.clone() ?? new Vector3();
  // place the creature on the ground next to the wanted position
  position.y = (surface.groundBelow(position, SPAWN_SEARCH) ?? position.y) + definition.stanceHeight;
  const up = new Vector3(0, 1, 0);
  const forward = new Vector3(Math.sin(options.heading ?? 0), 0, Math.cos(options.heading ?? 0));
  const orientation = new Quaternion();
  const control = new Quaternion();
  const velocity = new Vector3();
  let turnSpeed = 0;
  let cycle = 0;
  let pending = 0;
  const head: Frame = { position, orientation, up };
  const chain = createBodyChain(definition.body, head, surface, definition.stanceHeight);

  const legs: Leg[] = definition.legs.flatMap((pair, pairIndex) =>
    ([1, -1] as const).map((side, i) => {
      const [x, y, z] = pair.mount;
      const theta = side * MathUtils.degToRad(pair.heading);
      const isRigid = chain.isRigid[pair.bodyNode]!;
      const behind = isRigid ? chain.offsets[pair.bodyNode]! : 0;
      return {
        frame: isRigid ? 0 : pair.bodyNode,
        anchor: new Vector3(x * side, y, z - behind),
        isHeadLeg: pairIndex < HEAD_PAIRS,
        isLeading: false,
        rest: new Vector3(
          x * side + Math.sin(theta) * pair.reach,
          -definition.stanceHeight,
          z - behind + Math.cos(theta) * pair.reach,
        ),
        span: pair.segments.reduce((sum, segment) => sum + segment.length, 0),
        foothold: new Vector3(),
        normal: new Vector3(0, 1, 0),
        hasGround: false,
        isOnGround: false,
        plantedNormal: new Vector3(0, 1, 0),
        chain: { mount: new Vector3(x * side, y, z), side, heading: pair.heading, segments: pair.segments },
        phase: pair.phase[i]!,
        angles: [],
        liftoff: new Vector3(),
        state: {
          bodyNode: pair.bodyNode,
          points: Array.from({ length: pair.segments.length + 1 }, () => new Vector3()),
          foot: new Vector3(),
          isSwinging: false,
        },
      };
    }),
  );
  const headLegs = legs.filter((leg) => leg.isHeadLeg);
  const middle = headLegs.reduce((sum, leg) => sum + leg.rest.z - chain.offsets[leg.frame]!, 0) / headLegs.length;
  for (const leg of legs) leg.isLeading = leg.isHeadLeg && leg.rest.z - chain.offsets[leg.frame]! > middle;
  /** distance of the outermost foot from the body, for the foot speed while turning */
  const footRadius = Math.max(0, ...legs.map((leg) => Math.hypot(leg.rest.x, leg.rest.z)));

  const states = legs.map((leg) => leg.state);
  const current = createPose(definition.body.length, states);
  current.legs = states;

  const basis = new Matrix4();
  const side = new Vector3();
  const orient = (): void => {
    // keep forward in the surface plane
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    orientation.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, forward), up, forward));
  };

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
      turned.setFromAxisAngle(up, turnSpeed * ahead).multiply(orientation);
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

  const wanted = new Vector3();
  const change = new Vector3();
  const before = new Vector3();
  const cross = new Vector3();
  const drive = (input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    wanted.set(input.x, 0, input.z).applyQuaternion(control);
    wanted.addScaledVector(up, -wanted.dot(up)).setLength(strength);
    if (!isCharging) turnSpeed = 0;
    if (strength > 0 && wanted.lengthSq() > 0) {
      const difference = Math.atan2(cross.crossVectors(forward, wanted).dot(up), forward.dot(wanted));
      const limit = MathUtils.degToRad(movement.turnRate) * TICK;
      const turn = MathUtils.clamp(difference, -limit, limit);
      forward.applyAxisAngle(up, turn);
      turnSpeed = turn / TICK;
      orient();
    }
    velocity.addScaledVector(up, -velocity.dot(up));
    change.copy(wanted).multiplyScalar(movement.speed).sub(velocity).clampLength(0, movement.acceleration * TICK);
    velocity.add(change);
    before.copy(position);
    position.addScaledVector(velocity, TICK);
    surface.keepOutside(before, position, definition.stanceHeight * CLEARANCE);
  };

  const still: MoveInput = { x: 0, z: 0 };
  /** while charging the creature stands still */
  const aimInput = (): MoveInput => {
    if (chargeToward.lengthSq() > 0) {
      const wantedForward = chargeToward.clone().sub(position);
      wantedForward.addScaledVector(up, -wantedForward.dot(up));
      if (wantedForward.lengthSq() > 1e-4) {
        const angle = Math.atan2(new Vector3().crossVectors(forward, wantedForward).dot(up), forward.dot(wantedForward));
        const limit = MathUtils.degToRad(movement.turnRate) * TICK;
        forward.applyAxisAngle(up, MathUtils.clamp(angle, -limit, limit));
        turnSpeed = MathUtils.clamp(angle, -limit, limit) / TICK;
        orient();
      }
    }
    return still;
  };

  const surfaceUp = new Vector3();
  const center = new Vector3();
  const tilt = new Quaternion();
  const identity = new Quaternion();
  /** Body pose from the planted feet: up follows their surfaces, height stays at stance height above them. */
  const align = (): void => {
    surfaceUp.set(0, 0, 0);
    center.set(0, 0, 0);
    let planted = 0;
    for (const leg of headLegs) {
      if (leg.state.isSwinging) continue;
      if (leg.isOnGround) {
        surfaceUp.add(leg.plantedNormal);
        center.add(leg.state.foot);
        planted++;
      } else if (leg.isLeading && !leg.hasGround) {
        // nothing under a leading leg: an outer edge, so tip over it
        surfaceUp.add(forward);
      }
    }
    if (planted === 0 || surfaceUp.lengthSq() < 1e-6) return;
    center.divideScalar(planted);
    surfaceUp.normalize();
    const blend = 1 - Math.exp(-ALIGN_RATE * TICK);

    before.copy(up);
    tilt.setFromUnitVectors(before, surfaceUp);
    tilt.slerpQuaternions(identity, tilt.clone(), blend);
    up.applyQuaternion(tilt).normalize();
    forward.applyQuaternion(tilt);
    velocity.applyQuaternion(tilt);
    control.premultiply(tilt);
    if (up.y > FLOOR_UP) control.slerp(identity, blend);
    orient();

    const height = cross.subVectors(position, center).dot(up);
    before.copy(position);
    position.addScaledVector(up, (definition.stanceHeight - height) * blend);
    surface.keepOutside(before, position, definition.stanceHeight * CLEARANCE);
  };

  let mode: CreatureMode = 'attached';
  let flight: Flight | null = null;
  let airTime = 0;
  const takeOff = new Quaternion();
  const touchDown = new Quaternion();
  const landingUp = new Vector3();
  const landingForward = new Vector3();
  const worldUp = new Vector3(0, 1, 0);

  let isCharging = false;
  let power = 0;
  const chargeToward = new Vector3();
  let absorb = 0;
  let impact = 0;
  const takeOffFeet = legs.map(() => new Vector3());
  const jumpSpeed = (share: number): number => movement.jumpSpeed * MathUtils.lerp(MIN_POWER, 1, share);

  const planJump = (point: Vector3, normal: Vector3, share: number): Flight | null => {
    if (mode !== 'attached') return null;
    const target = point.clone().addScaledVector(normal, definition.stanceHeight);
    return planFlight(surface, position, target, jumpSpeed(share), definition.stanceHeight * CLEARANCE);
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
    const world = new Matrix4().makeBasis(new Vector3().crossVectors(worldUp, flat), worldUp, flat);
    const body = new Matrix4().makeBasis(new Vector3().crossVectors(up, forward), up, forward);
    control.setFromRotationMatrix(body.multiply(world.transpose()));
  };

  const takeToAir = (): void => {
    mode = 'airborne';
    airTime = 0;
    turnSpeed = 0;
    isCharging = false;
    power = 0;
    absorb = 0;
    legs.forEach((leg, i) => takeOffFeet[i]!.copy(leg.state.foot));
    for (const leg of legs) {
      leg.state.isSwinging = true;
      leg.isOnGround = false;
    }
  };

  const jump = (point: Vector3, normal: Vector3, share = 1): boolean => {
    const planned = planJump(point, normal, share);
    if (!planned) return false;
    flight = planned;
    takeOff.copy(orientation);
    landingUp.copy(normal).normalize();
    // face the direction of travel along the landing surface
    landingForward.copy(planned.velocity).addScaledVector(landingUp, -planned.velocity.dot(landingUp));
    if (landingForward.lengthSq() < 1e-6) landingForward.copy(forward).addScaledVector(landingUp, -forward.dot(landingUp));
    if (landingForward.lengthSq() < 1e-6) landingForward.set(0, 0, 1).addScaledVector(landingUp, -landingUp.z);
    landingForward.normalize();
    side.crossVectors(landingUp, landingForward);
    touchDown.setFromRotationMatrix(basis.makeBasis(side, landingUp, landingForward));
    takeToAir();
    return true;
  };

  const cancelCharge = (): void => {
    isCharging = false;
    power = 0;
  };

  const release = (target?: { point: Vector3; normal: Vector3 } | null): void => {
    if (!isCharging) return;
    const share = power;
    cancelCharge();
    if (target && jump(target.point, target.normal, share)) return;
    // not enough power for the target, or none aimed at: leap as far as it carries, and let the fall find the ground
    const heading = target ? target.point.clone().sub(position) : forward.clone();
    heading.addScaledVector(up, -heading.dot(up));
    if (heading.lengthSq() < 1e-6) heading.copy(forward);
    velocity.copy(heading.normalize()).add(up).setLength(jumpSpeed(share) * 0.75);
    flight = null;
    takeToAir();
  };

  const letGo = (): void => {
    if (mode !== 'attached') return;
    flight = null;
    velocity.addScaledVector(up, PUSH_OFF);
    takeToAir();
  };

  /** puts the creature onto a surface and plants every foot */
  const land = (normal: Vector3, speed: number): void => {
    mode = 'attached';
    absorb = ABSORB_TIME;
    impact = Math.min(1, speed / HARD_LANDING);
    up.copy(normal).normalize();
    orient();
    velocity.set(0, 0, 0);
    chain.reset();
    for (const leg of legs) {
      probe(leg, 0, rest, 0);
      leg.state.foot.copy(leg.foothold);
      leg.plantedNormal.copy(leg.normal);
      leg.isOnGround = leg.hasGround;
      leg.state.isSwinging = false;
    }
  };

  const rest = new Vector3();
  const offset = new Vector3();

  const hit = new Vector3();
  const hitNormal = new Vector3();
  const reachTo = new Vector3();
  const down = new Vector3();
  const tucked = new Vector3();
  const fly = (): void => {
    airTime += TICK;
    let progress = 0;
    if (flight) {
      progress = Math.min(1, airTime / flight.duration);
      flightPoint(flight, progress * flight.duration, position);
      orientation.slerpQuaternions(takeOff, touchDown, MathUtils.smoothstep(progress, 0, 1));
      up.set(0, 1, 0).applyQuaternion(orientation);
      forward.set(0, 0, 1).applyQuaternion(orientation);
    } else {
      velocity.y -= GRAVITY * TICK;
      before.copy(position);
      position.addScaledVector(velocity, TICK);
      // whatever lies ahead within a stance height is grabbed
      reachTo.copy(velocity).setLength(definition.stanceHeight).add(position);
      down.copy(position).y -= definition.stanceHeight;
      const found =
        surface.cast(before, reachTo, hit, hitNormal) ||
        (velocity.y < 0 && surface.cast(position, down, hit, hitNormal));
      // not the surface just left
      if (found && velocity.dot(hitNormal) < 0) {
        position.copy(hit).addScaledVector(hitNormal, definition.stanceHeight);
        surface.keepOutside(hit, position, definition.stanceHeight * CLEARANCE);
        land(hitNormal, -velocity.dot(hitNormal));
        carryControl(forward);
        return;
      }
      surface.keepOutside(before, position, definition.stanceHeight * CLEARANCE);
      tilt.setFromUnitVectors(up, worldUp);
      tilt.slerpQuaternions(identity, tilt.clone(), 1 - Math.exp(-RIGHTING_RATE * TICK));
      up.applyQuaternion(tilt).normalize();
      forward.applyQuaternion(tilt);
      orient();
    }
    chain.follow(TICK);

    const lifted = liftBlend(airTime);
    legs.forEach((leg, i) => {
      const node = chain.nodes[leg.frame]!;
      airbornePose(leg.rest, airTime, progress, tucked).applyQuaternion(node.orientation).add(node.position);
      leg.state.foot.lerpVectors(takeOffFeet[i]!, tucked, lifted);
    });

    if (flight && progress === 1) {
      const direction = flight.velocity;
      const flightAtEnd = flight;
      flight = null;
      forward.copy(landingForward);
      const arrival = flightAtEnd.velocity.clone();
      arrival.y -= GRAVITY * flightAtEnd.duration;
      land(landingUp, Math.max(0, -arrival.dot(landingUp)));
      carryControl(direction);
    }
  };
  const step = (): void => {
    const footSpeed = velocity.length() + Math.abs(turnSpeed) * footRadius;
    // new swings only while moving or while a planted foot is out of place; running swings always finish
    const isStepping =
      footSpeed > 1e-3 ||
      legs.some((leg) => {
        if (leg.state.isSwinging) return false;
        probe(leg, 0, rest, 0);
        return leg.foothold.distanceTo(leg.state.foot) > SETTLE_DISTANCE;
      });
    const cadence = cadenceFor(gait, footSpeed);
    if (isStepping || legs.some(({ state }) => state.isSwinging)) cycle += cadence * TICK;

    for (const leg of legs) {
      const { state } = leg;
      const node = chain.nodes[leg.frame]!;
      const progress = swingProgress(gait, cycle, leg.phase);
      // a swing only starts at its beginning, so no foot jumps into the middle of an arc
      const starts = !state.isSwinging && isStepping && progress !== null && progress <= (cadence * TICK) / gait.swingFraction;
      if (starts) {
        state.isSwinging = true;
        rest.copy(leg.rest).applyQuaternion(node.orientation).add(node.position);
        leg.liftoff.subVectors(state.foot, rest).applyQuaternion(turned.copy(node.orientation).invert());
      }
      if (!state.isSwinging) {
        // a foot without ground, or left out of reach by the body, lets go and travels with the body until it steps
        anchor.copy(leg.anchor).applyQuaternion(node.orientation).add(node.position);
        if (!leg.isOnGround || anchor.distanceTo(state.foot) > leg.span) {
          leg.isOnGround = false;
          state.foot.copy(leg.rest).applyQuaternion(node.orientation).add(node.position);
        }
        continue;
      }

      const t = progress ?? 1;
      const remaining = ((1 - t) * gait.swingFraction) / cadence;
      const stance = (1 - gait.swingFraction) / cadence;
      // land ahead of the rest point by half of what the body will travel during the stance
      probe(leg, remaining, rest, stance / 2);
      // the arc is blended relative to the body, so a swinging foot never trails behind a fast creature
      const blend = MathUtils.smoothstep(t, 0, 1);
      offset
        .subVectors(leg.foothold, rest)
        .applyQuaternion(turned.invert())
        .lerp(leg.liftoff, 1 - blend)
        .applyQuaternion(node.orientation);
      state.foot.copy(leg.rest).applyQuaternion(node.orientation).add(node.position).add(offset);
      state.foot.addScaledVector(node.up, Math.sin(Math.PI * t) * gait.stepHeight);
      if (progress === null) {
        state.foot.copy(leg.foothold);
        leg.plantedNormal.copy(leg.normal);
        leg.isOnGround = leg.hasGround;
        state.isSwinging = false;
      }
    }
  };

  const target = new Vector3();
  const inverse = new Quaternion();
  const lean = new Quaternion();
  const leftAxis = new Vector3(1, 0, 0);
  const solve = (): void => {
    // ease in, so the body sinks quickly and then tenses the last bit
    const crouch = isCharging ? 1 - (1 - power) ** 2 : 0;
    const landing = absorb > 0 ? Math.sin(Math.PI * (1 - absorb / ABSORB_TIME)) * impact : 0;
    const dip = definition.stanceHeight * CROUCH_DEPTH * Math.max(crouch, landing);
    lean.setFromAxisAngle(leftAxis, -CROUCH_LEAN * crouch);
    current.orientation.copy(orientation).multiply(lean);
    chain.nodes.forEach((node, i) => {
      const shown = current.bodyOrientations[i]!.copy(node.orientation);
      if (chain.isRigid[i]) {
        shown.multiply(lean);
        current.bodyNodes[i]!.set(0, 0, -chain.offsets[i]!).applyQuaternion(shown).add(position);
      } else {
        current.bodyNodes[i]!.copy(node.position);
      }
      current.bodyNodes[i]!.addScaledVector(node.up, -dip);
    });
    for (const leg of legs) {
      const node = current.bodyNodes[leg.state.bodyNode]!;
      const shown = current.bodyOrientations[leg.state.bodyNode]!;
      target.subVectors(leg.state.foot, node).applyQuaternion(inverse.copy(shown).invert());
      solveLeg(leg.chain, target, leg.angles, leg.state.points);
      for (const point of leg.state.points) point.applyQuaternion(shown).add(node);
    }
  };

  orient();
  chain.reset();
  for (const leg of legs) {
    probe(leg, 0, rest, 0);
    leg.state.foot.copy(leg.foothold);
    leg.plantedNormal.copy(leg.normal);
    leg.isOnGround = leg.hasGround;
  }
  solve();

  const previous = createPose(definition.body.length, states);
  const pose = createPose(definition.body.length, states);
  copyPose(previous, current);
  copyPose(pose, current);

  const update = (dt: number, input: MoveInput = { x: 0, z: 0 }): void => {
    pending += Math.min(dt, MAX_FRAME);
    while (pending >= TICK) {
      copyPose(previous, current);
      absorb = Math.max(0, absorb - TICK);
      if (mode === 'airborne') {
        fly();
      } else {
        if (isCharging) power = Math.min(1, power + TICK / movement.chargeTime);
        drive(isCharging ? aimInput() : input);
        chain.follow(TICK);
        step();
        align();
        if (surface.distanceTo(position) > definition.stanceHeight * DETACH) {
          flight = null;
          takeToAir();
        }
      }
      solve();
      pending -= TICK;
    }
    blendPose(pose, previous, current, pending / TICK);
  };

  const shift = (x: number, z: number): void => {
    const move = new Vector3(-x, 0, -z);
    const posed = [current, previous, pose].flatMap((p) => [
      ...p.bodyNodes,
      ...p.legs.flatMap((leg) => [leg.foot, ...leg.points]),
    ]);
    // `current.legs` shares its vectors with the leg states, so each vector is moved once
    const points = new Set([position, ...posed, ...legs.map((leg) => leg.foothold), ...takeOffFeet]);
    if (flight) points.add(flight.from);
    if (chargeToward.lengthSq() > 0) points.add(chargeToward);
    for (const point of points) point.add(move);
    chain.shift(x, z);
  };

  return {
    definition,
    pose,
    update,
    shift,
    get mode() {
      return mode;
    },
    get power() {
      return power;
    },
    charge: (toward) => {
      if (mode !== 'attached') return;
      isCharging = true;
      if (toward) chargeToward.copy(toward);
      else chargeToward.set(0, 0, 0);
    },
    release,
    cancelCharge,
    canJump: (point, normal) => planJump(point, normal, isCharging ? power : 1) !== null,
    jump,
    letGo,
  };
}
