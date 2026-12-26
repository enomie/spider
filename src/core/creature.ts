import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { GRAVITY } from '../shared/constants';
import { cadenceFor, swingProgress } from './gait';
import { flightPoint, planFlight, type Flight } from './jump';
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
/** how far the legs are drawn in during a flight, as a share of the rest position */
const TUCK = 0.7;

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
  canJump(point: Vector3, normal: Vector3): boolean;
  /** jumps onto a surface point; false if it cannot be reached or the creature is in the air */
  jump(point: Vector3, normal: Vector3): boolean;
  /** lets go of the surface and falls */
  letGo(): void;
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
  /** rest point relative to the body origin, in body space */
  rest: Vector3;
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

  const legs: Leg[] = definition.legs.flatMap((pair) =>
    ([1, -1] as const).map((side, i) => {
      const [x, y, z] = pair.mount;
      const theta = side * MathUtils.degToRad(pair.heading);
      return {
        rest: new Vector3(
          x * side + Math.sin(theta) * pair.reach,
          -definition.stanceHeight,
          z + Math.cos(theta) * pair.reach,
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
  let behind = 0;
  const offsets = definition.body.map(({ spacing }) => -(behind += spacing));
  for (const leg of legs) leg.rest.z += offsets[leg.state.bodyNode]!;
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
  /**
   * Looks for ground around the rest point of a leg, `ahead` seconds from now at the current movement. Writes the rest
   * point into `rest` and the ground into `leg.foothold`; without ground the foothold is the rest point.
   */
  const probe = (leg: Leg, ahead: number, rest: Vector3, shift: number): void => {
    turned.setFromAxisAngle(up, turnSpeed * ahead).multiply(orientation);
    mount.copy(position).addScaledVector(velocity, ahead);
    rest.copy(leg.rest).applyQuaternion(turned).add(mount);
    reach.copy(rest).addScaledVector(velocity, shift).sub(mount);
    anchor.copy(leg.chain.mount);
    anchor.z += offsets[leg.state.bodyNode]!;
    anchor.applyQuaternion(turned).add(mount);
    leg.hasGround = surface.findFoothold(
      mount, up, reach, definition.stanceHeight, anchor, leg.span, leg.foothold, leg.normal,
    );
    if (!leg.hasGround) {
      leg.foothold.copy(mount).add(reach);
      leg.normal.copy(up);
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
    turnSpeed = 0;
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

  const surfaceUp = new Vector3();
  const center = new Vector3();
  const tilt = new Quaternion();
  const identity = new Quaternion();
  /** Body pose from the planted feet: up follows their surfaces, height stays at stance height above them. */
  const align = (): void => {
    surfaceUp.set(0, 0, 0);
    center.set(0, 0, 0);
    let planted = 0;
    for (const leg of legs) {
      if (leg.state.isSwinging) continue;
      if (leg.isOnGround) {
        surfaceUp.add(leg.plantedNormal);
        center.add(leg.state.foot);
        planted++;
      } else if (leg.rest.z > 0 && !leg.hasGround) {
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

  const planJump = (point: Vector3, normal: Vector3): Flight | null => {
    if (mode !== 'attached') return null;
    const target = point.clone().addScaledVector(normal, definition.stanceHeight);
    return planFlight(surface, position, target, movement.jumpSpeed, definition.stanceHeight * CLEARANCE);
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
    for (const leg of legs) {
      leg.state.isSwinging = true;
      leg.isOnGround = false;
    }
  };

  const jump = (point: Vector3, normal: Vector3): boolean => {
    const planned = planJump(point, normal);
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

  const letGo = (): void => {
    if (mode !== 'attached') return;
    flight = null;
    velocity.addScaledVector(up, PUSH_OFF);
    takeToAir();
  };

  /** puts the creature onto a surface and plants every foot */
  const land = (normal: Vector3): void => {
    mode = 'attached';
    up.copy(normal).normalize();
    orient();
    velocity.set(0, 0, 0);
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
        land(hitNormal);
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

    // legs drawn in during the flight and spread again shortly before landing
    const spread = flight ? Math.max(1 - progress * 5, MathUtils.smoothstep(progress, 0.6, 1)) : 1;
    for (const leg of legs) {
      tucked.copy(leg.rest).multiplyScalar(TUCK);
      leg.state.foot.lerpVectors(tucked, leg.rest, spread).applyQuaternion(orientation).add(position);
    }

    if (flight && progress === 1) {
      const direction = flight.velocity;
      flight = null;
      forward.copy(landingForward);
      land(landingUp);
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
      const progress = swingProgress(gait, cycle, leg.phase);
      // a swing only starts at its beginning, so no foot jumps into the middle of an arc
      const starts = !state.isSwinging && isStepping && progress !== null && progress <= (cadence * TICK) / gait.swingFraction;
      if (starts) {
        state.isSwinging = true;
        rest.copy(leg.rest).applyQuaternion(orientation).add(position);
        leg.liftoff.subVectors(state.foot, rest).applyQuaternion(turned.copy(orientation).invert());
      }
      if (!state.isSwinging) {
        // a foot without ground, or left out of reach by the body, lets go and travels with the body until it steps
        anchor.copy(leg.chain.mount);
        anchor.z += offsets[state.bodyNode]!;
        anchor.applyQuaternion(orientation).add(position);
        if (!leg.isOnGround || anchor.distanceTo(state.foot) > leg.span) {
          leg.isOnGround = false;
          state.foot.copy(leg.rest).applyQuaternion(orientation).add(position);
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
        .applyQuaternion(orientation);
      state.foot.copy(leg.rest).applyQuaternion(orientation).add(position).add(offset);
      state.foot.addScaledVector(up, Math.sin(Math.PI * t) * gait.stepHeight);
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
  const solve = (): void => {
    current.orientation.copy(orientation);
    current.bodyNodes.forEach((node, i) => node.set(0, 0, offsets[i]!).applyQuaternion(orientation).add(position));
    inverse.copy(orientation).invert();
    for (const leg of legs) {
      const node = current.bodyNodes[leg.state.bodyNode]!;
      target.subVectors(leg.state.foot, node).applyQuaternion(inverse);
      solveLeg(leg.chain, target, leg.angles, leg.state.points);
      for (const point of leg.state.points) point.applyQuaternion(orientation).add(node);
    }
  };

  orient();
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
      if (mode === 'airborne') {
        fly();
      } else {
        drive(input);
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

  return {
    definition,
    pose,
    update,
    get mode() {
      return mode;
    },
    canJump: (point, normal) => planJump(point, normal) !== null,
    jump,
    letGo,
  };
}
