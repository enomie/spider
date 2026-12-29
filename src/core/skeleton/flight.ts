/** Off the surfaces: pushing off, leaping and falling, and taking hold again. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../../shared/constants';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { createAbsorber } from '../absorber';
import type { createCharge } from '../charge';
import type { createImpact } from '../impact';
import { jumpPathPoint, planJumpPath, type JumpPath, chargedSpeed, LEAP_SHARE } from '../jump';
import { turnAirBody, type AirLimits } from '../air-body';
import { findPushLimbs, pushShare, LONE_PUSH, TRAIL } from '../push-off';
import type { createSurface } from '../surface';
import type { BodyFrame } from './body-frame';
import { type createBodyPath } from './body-path';
import { SETTLE, type createFootwork } from './footwork';
import { cycleAtTouchDown, findArrivedLimbs } from '../touch-down';
import { PAW_PHASES } from './walk';
import type { GaitState } from './gait-state';
import { FLOOR } from './locomotion-axes';
import type { Rig } from './rig';
import { WORLD_UP } from '../math';

/** how fast a falling or flying body turns to where it lands, per second */
const RIGHTING = 8;
/** speed away from the surface when letting go, meters per second */
const LET_GO_SPEED = 0.8;
/** a landing turn this close is done, radians */
const SETTLED = 0.05;

export interface FlightOptions {
  animal: AnimalMotion;
  rig: Rig;
  surface: ReturnType<typeof createSurface>;
  path: ReturnType<typeof createBodyPath>;
  footwork: ReturnType<typeof createFootwork>;
  body: BodyFrame;
  state: GaitState;
  charge: ReturnType<typeof createCharge>;
  absorber: ReturnType<typeof createAbsorber>;
  impact: ReturnType<typeof createImpact>;
  limits: AirLimits;
}

export function createFlight({ animal, rig, surface, path, footwork, body, state, charge, absorber, impact, limits }: FlightOptions) {
  const { height, frontZ, hindZ } = rig;
  const { center, forward, up, flying, girdles } = body;
  const velocity = new Vector3();
  /** the path it flies, and the frame it wants to land in */
  let flight: { path: JumpPath | null; time: number; frame: Quaternion } = { path: null, time: 0, frame: new Quaternion() };
  /** let go of the jump key: it pushes off as soon as a limb can */
  let pending: { share: number; target: { point: Vector3; normal: Vector3 } | null } | null = null;
  const turned = new Quaternion();
  const spin = new Vector3();
  const basis = new Matrix4();
  const side = new Vector3();
  const frameOf = (up: Vector3, forward: Vector3, out: Quaternion): Quaternion => {
    // square onto a wall there is no way along it but up
    side.crossVectors(up, forward);
    if (side.lengthSq() < 1e-4) side.crossVectors(up, WORLD_UP);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    return out.setFromRotationMatrix(basis.makeBasis(side, up, new Vector3().crossVectors(side, up)));
  };
  const air = { center: new Vector3(), up: new Vector3(), forward: new Vector3() };

  const setFlying = (): void => {
    const length = frontZ - hindZ;
    for (const [girdle, share] of [[flying.front, 0.5], [flying.rear, -0.5]] as const) {
      girdle.point.copy(air.center).addScaledVector(air.forward, length * share);
      girdle.up.copy(air.up);
      girdle.forward.copy(air.forward);
    }
  };

  const takeOff = (jump: JumpPath | null, landingUp: Vector3, travel: Vector3): void => {
    air.center.copy(center);
    air.up.copy(up);
    air.forward.copy(forward);
    frameOf(up, forward, turned);
    spin.set(0, 0, 0);
    flight = { path: jump, time: 0, frame: frameOf(landingUp, travel, new Quaternion()) };
    pending = null;
    absorber.release();
    state.curving = 0;
    body.isAirborne = true;
    body.isTurning = false;
    setFlying();
  };

  /** holds a surface again, its normal `normal`, facing along `travel` */
  const land = (point: Vector3, normal: Vector3, travel: Vector3, arrival: Vector3): void => {
    const along = travel.clone().addScaledVector(normal, -travel.dot(normal));
    if (along.lengthSq() < 1e-4) along.copy(forward).addScaledVector(normal, -forward.dot(normal));
    if (along.lengthSq() < 1e-4) along.set(0, 0, 1).addScaledVector(normal, -normal.z);
    along.normalize();
    const shoulderPoint = point.clone().addScaledVector(along, (frontZ - hindZ) / 2);
    path.reset(shoulderPoint, normal, along);
    path.tilt.setFromUnitVectors(WORLD_UP, normal);
    state.control.copy(path.tilt);
    state.carried.copy(path.tilt);
    body.isAirborne = false;
    state.unsupported = 0;
    // what the air did not finish of the turn goes on at the same rate
    frameOf(normal, along, flight.frame);
    body.isTurning = true;
    // what it does not run on with, the legs take up
    absorber.hit(arrival.clone().addScaledVector(along, -state.movingSpeed), height * animal.jump.crouchDepth, animal.jump.absorbTime);
    // the paws that have arrived take hold; the others swing on to their footholds
    const arrived = findArrivedLimbs(footwork.gaps(), SETTLE);
    const { swingFraction } = animal.gaits[0];
    state.cycle = cycleAtTouchDown(state.cycle, PAW_PHASES[arrived[0]!]!, swingFraction);
    footwork.touchDown(path.front, path.rear, arrived, animal.jump.secondPawTime, state.cycle, PAW_PHASES);
  };

  const aim = new Vector3();

  const ahead = new Vector3();
  const struck = new Vector3();
  const face = new Vector3();
  /**
   * A leap that meets a face takes hold of it, if the face goes on high enough for its length; otherwise it loses its way into
   * it, to drop down before it. Returns whether it holds.
   */
  const strike = (dt: number): boolean => {
    ahead.set(velocity.x, 0, velocity.z);
    const level = ahead.length();
    if (level < 1e-3) return false;
    // as far ahead as its forequarters and head reach
    const reach = frontZ - hindZ + level * dt;
    ahead.multiplyScalar(reach / level).add(air.center);
    if (!surface.cast(air.center, ahead, struck, face) || Math.abs(face.y) >= FLOOR) return false;
    face.setY(0).normalize();
    // the hind paws need wall below the point it strikes, the forepaws above
    const half = (frontZ - hindZ) / 2;
    const ground = surface.groundBelow(air.center, 0, air.center.y - struck.y + 10);
    // struck low down, it takes hold just high enough for the hind paws
    if (ground !== null) struck.y = Math.max(struck.y, ground + half);
    const above = ahead.copy(air.center).setY(struck.y + half);
    if (surface.cast(above, above.clone().addScaledVector(face, -reach - height), new Vector3())) {
      state.movingSpeed = Math.min(state.movingSpeed, animal.mover.climbSpeed);
      impact.hit(-velocity.dot(face));
      land(struck.clone().addScaledVector(face, height), face.clone(), WORLD_UP.clone(), velocity.clone());
      return true;
    }
    impact.hit(-velocity.dot(face));
    velocity.addScaledVector(face, -Math.min(0, velocity.dot(face)));
    return false;
  };

  const finishTurn = (dt: number): void => {
    if (!body.isTurning) return;
    if (turnAirBody(turned, spin, flight.frame, 0, dt, limits) < SETTLED) body.isTurning = false;
    air.up.set(0, 1, 0).applyQuaternion(turned);
    air.forward.set(0, 0, 1).applyQuaternion(turned);
    air.center.addVectors(path.front.point, path.rear.point).multiplyScalar(0.5);
    setFlying();
  };

  const fly = (dt: number): void => {
    flight.time += dt;
    const jump = flight.path;
    if (jump) {
      jumpPathPoint(jump, Math.min(flight.time, jump.duration), air.center);
    } else {
      velocity.y -= GRAVITY * dt;
      if (strike(dt)) return;
      air.center.addScaledVector(velocity, dt);
    }
    turnAirBody(turned, spin, flight.frame, jump ? jump.duration - flight.time : 1 / RIGHTING, dt, limits);
    air.up.set(0, 1, 0).applyQuaternion(turned);
    air.forward.set(0, 0, 1).applyQuaternion(turned);
    setFlying();
    const speed = jump ? jump.velocity.length() : velocity.length();
    footwork.fly(dt, flying.front, true, true, animal.jump.reachTime, speed);
    footwork.fly(dt, flying.rear, false, true, animal.jump.reachTime, speed);
    if (jump) {
      if (flight.time >= jump.duration) {
        const at = jumpPathPoint(jump, jump.duration, new Vector3());
        const arrival = jump.velocity.clone().setY(jump.velocity.y - GRAVITY * jump.duration);
        land(at, aim.set(0, 1, 0).applyQuaternion(flight.frame).clone(), aim.set(0, 0, 1).applyQuaternion(flight.frame).clone(), arrival);
      }
      return;
    }
    const below = surface.groundBelow(air.center, height);
    if (velocity.y <= 0 && below !== null && air.center.y - below <= height) {
      impact.hit(-velocity.y);
      land(air.center.clone().setY(below + height), WORLD_UP, velocity.clone(), velocity);
    }
  };

  const fullSpeed = (share: number): number => chargedSpeed(state.isSprinting ? animal.mover.sprintJumpSpeed : animal.mover.jumpSpeed, share);

  const jumpTo = (point: Vector3, normal: Vector3, share: number, strength = 1): JumpPath | null => {
    if (body.isAirborne) return null;
    const target = point.clone().addScaledVector(normal, height);
    const most = fullSpeed(share) * strength;
    return planJumpPath(surface, center, target, most + state.movingSpeed, height * 0.65);
  };

  const release = (target: { point: Vector3; normal: Vector3 } | null): void => {
    if (!charge.isHeld) return;
    const share = charge.take();
    if (body.isAirborne) return;
    pending = { share, target: target && { point: target.point.clone(), normal: target.normal.clone() } };
  };

  /** the planted limbs push; with none that can, it waits for the next footfall */
  const pushOff = (): void => {
    if (!pending || body.isAirborne) return;
    const [front, rear] = girdles();
    const limbs = footwork.feet.map(({ point, isSwinging, definition }) => {
      const girdle = definition.isFront ? front : rear;
      return { isFront: definition.isFront, isSwinging, ahead: aim.subVectors(point, girdle.point).dot(girdle.forward) - definition.rest.z };
    });
    const length = footwork.feet.reduce((sum, foot) => sum + foot.definition.length, 0) / footwork.feet.length;
    const pushing = findPushLimbs(limbs, TRAIL * length);
    if (pushing.length === 0) return;
    const { share, target } = pending;
    const strength = pushShare(pushing.length, limbs.length, LONE_PUSH);
    pending = null;
    const jump = target && jumpTo(target.point, target.normal, share, strength);
    if (jump) {
      takeOff(jump, target.normal, jump.velocity.clone().setY(0).normalize());
      return;
    }
    // no target in reach: a leap ahead as far as it carries
    const toward = target ? target.point.clone().sub(center) : forward.clone();
    toward.addScaledVector(up, -toward.dot(up)).normalize();
    velocity.copy(toward).multiplyScalar(state.movingSpeed).add(toward.clone().add(up).setLength(fullSpeed(share) * strength * LEAP_SHARE));
    takeOff(null, WORLD_UP, toward.clone().setY(0).normalize());
  };

  return {
    fly,
    finishTurn,
    jumpTo,
    release,
    pushOff,
    /** drops, moving at `from` */
    drop: (from: Vector3, travel: Vector3): void => {
      velocity.copy(from);
      takeOff(null, WORLD_UP, travel);
    },
    /** leaves a wall or ceiling and drops */
    letGo: (): void => {
      if (body.isAirborne || up.y >= FLOOR) return;
      charge.cancel();
      pending = null;
      velocity.copy(up).multiplyScalar(LET_GO_SPEED);
      takeOff(null, WORLD_UP, forward);
    },
    /** the floating origin moved by (x, z): what a leap keeps in world coordinates */
    shift(x: number, z: number): void {
      for (const point of [air.center, flying.front.point, flying.rear.point, flight.path?.from, pending?.target?.point]) {
        if (!point) continue;
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
