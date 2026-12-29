/** Off the surfaces: rearing up and pushing off, leaping and falling, and taking hold again. */
import { MathUtils, Vector3 } from 'three';
import { GRAVITY } from '../../shared/constants';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { createAbsorber } from '../absorber';
import type { createCharge } from '../charge';
import type { createImpact } from '../impact';
import { jumpPathPoint, planJumpPath, type JumpPath, chargedSpeed, LEAP_SHARE } from '../jump';
import { dampShare } from '../math';
import type { createSurface } from '../surface';
import type { BodyFrame } from './body-frame';
import { createGirdle, type createBodyPath } from './body-path';
import { SETTLE, type createFootwork } from './footwork';
import { cycleAtTouchDown, findArrivedLimbs } from '../touch-down';
import { PAW_PHASES } from './walk';
import type { GaitState } from './gait-state';
import { FLOOR, UP } from './locomotion-axes';
import type { Rig } from './rig';

/** how fast a falling or flying body turns to where it lands, per second */
const RIGHTING = 8;
/** speed away from the surface when letting go, meters per second */
const LET_GO_SPEED = 0.8;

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
}

export function createFlight({ animal, rig, surface, path, footwork, body, state, charge, absorber, impact }: FlightOptions) {
  const { height, frontZ, hindZ } = rig;
  const { center, forward, up, flying, touched, girdles } = body;
  const velocity = new Vector3();
  let flight: { path: JumpPath | null; time: number; up: Vector3; forward: Vector3; push: number } = {
    path: null, time: 0, up: new Vector3(0, 1, 0), forward: new Vector3(0, 0, 1), push: 0,
  };
  /** the girdles as the push off began */
  const stance = { front: createGirdle(), rear: createGirdle() };
  /** from the start of the jump path to where the reared body is */
  const offset = new Vector3();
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
    // off a floor it rears up first, hind paws still down
    const push = jump && up.y >= FLOOR ? animal.jump.pushTime : 0;
    const [front, rear] = girdles();
    for (const [kept, girdle] of [[stance.front, front], [stance.rear, rear]] as const) {
      kept.point.copy(girdle.point);
      kept.up.copy(girdle.up);
      kept.forward.copy(girdle.forward);
    }
    flight = { path: jump, time: 0, up: landingUp.clone(), forward: travel.clone(), push };
    offset.set(0, 0, 0);
    body.settle = null;
    absorber.release();
    state.curving = 0;
    body.isAirborne = true;
    setFlying();
    if (push > 0) {
      flying.front.point.copy(stance.front.point);
      flying.rear.point.copy(stance.rear.point);
    }
  };

  /** holds a surface again, its normal `normal`, facing along `travel` */
  const land = (point: Vector3, normal: Vector3, travel: Vector3, arrival: Vector3): void => {
    const along = travel.clone().addScaledVector(normal, -travel.dot(normal));
    if (along.lengthSq() < 1e-4) along.copy(forward).addScaledVector(normal, -forward.dot(normal));
    if (along.lengthSq() < 1e-4) along.set(0, 0, 1).addScaledVector(normal, -normal.z);
    along.normalize();
    const shoulderPoint = point.clone().addScaledVector(along, (frontZ - hindZ) / 2);
    path.reset(shoulderPoint, normal, along);
    path.tilt.setFromUnitVectors(UP, normal);
    state.control.copy(path.tilt);
    state.carried.copy(path.tilt);
    body.isAirborne = false;
    state.unsupported = 0;
    // what it does not run on with, the legs take up
    absorber.hit(arrival.clone().addScaledVector(along, -state.movingSpeed), height * animal.jump.crouchDepth, animal.jump.absorbTime);
    for (const [i, air] of [flying.front, flying.rear].entries()) {
      const ground = i === 0 ? path.front : path.rear;
      touched[i]!.point.subVectors(air.point, ground.point);
      touched[i]!.up.subVectors(air.up, ground.up);
      touched[i]!.forward.subVectors(air.forward, ground.forward);
    }
    body.settle = 0;
    // the paws that have arrived take hold; the others swing on to their footholds
    const arrived = findArrivedLimbs(footwork.gaps(), SETTLE);
    const { swingFraction } = animal.gaits[0];
    state.cycle = cycleAtTouchDown(state.cycle, PAW_PHASES[arrived[0]!]!, swingFraction);
    footwork.touchDown(path.front, path.rear, arrived, animal.jump.secondPawTime, state.cycle, PAW_PHASES);
  };

  const axis = new Vector3();
  const aim = new Vector3();
  const drive = new Vector3();
  /** the forepaws are up, the shoulders rise about the hips */
  const pushOff = (dt: number): void => {
    flight.time += dt;
    const share = Math.min(1, flight.time / flight.push);
    const span = aim.subVectors(stance.front.point, stance.rear.point);
    axis.crossVectors(span, stance.rear.up).normalize();
    const rear = animal.jump.rearUp * MathUtils.smoothstep(share, 0, 1);
    flying.front.point.copy(stance.rear.point).add(span.applyAxisAngle(axis, rear));
    // the hips drive forward and up, as fast at the end as the flight begins
    const { velocity: away, from } = flight.path!;
    drive.copy(away).multiplyScalar((flight.push * share ** 2) / 2).clampLength(0, animal.jump.drive);
    flying.front.point.add(drive);
    flying.front.forward.copy(stance.front.forward).applyAxisAngle(axis, rear);
    flying.front.up.copy(stance.front.up).applyAxisAngle(axis, rear);
    flying.rear.point.copy(stance.rear.point).add(drive);
    footwork.fly(dt, flying.front, true, false, animal.jump.reachTime, flight.path!.velocity.length());
    if (share < 1) return;
    air.center.addVectors(flying.front.point, flying.rear.point).multiplyScalar(0.5);
    air.forward.copy(span).normalize();
    air.up.copy(stance.rear.up).applyAxisAngle(axis, rear);
    offset.subVectors(air.center, from);
    flight.push = 0;
    flight.time = 0;
  };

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
      land(struck.clone().addScaledVector(face, height), face.clone(), UP.clone(), velocity.clone());
      return true;
    }
    impact.hit(-velocity.dot(face));
    velocity.addScaledVector(face, -Math.min(0, velocity.dot(face)));
    return false;
  };

  const fly = (dt: number): void => {
    const turn = dampShare(RIGHTING, dt);
    if (flight.push > 0) {
      pushOff(dt);
      return;
    }
    flight.time += dt;
    const jump = flight.path;
    /** how far it has stretched for the landing */
    let reach = 0;
    /** onto a floor it comes nose down */
    const isDiving = jump !== null && flight.up.y >= FLOOR;
    const dive = (frontZ - hindZ) * Math.sin(animal.jump.landPitch);
    if (jump) {
      const share = Math.min(1, flight.time / jump.duration);
      jumpPathPoint(jump, share * jump.duration, air.center);
      air.center.addScaledVector(offset, 1 - share);
      reach = MathUtils.smoothstep(flight.time, jump.duration - 2 * animal.jump.reachTime, jump.duration);
      if (isDiving) air.center.y += (dive / 2) * reach;
    } else {
      velocity.y -= GRAVITY * dt;
      if (strike(dt)) return;
      air.center.addScaledVector(velocity, dt);
    }
    air.up.lerp(flight.up, turn).normalize();
    aim.copy(flight.forward);
    if (isDiving) {
      // the nose follows the flight, then goes down for the forepaws
      const level = Math.hypot(jump.velocity.x, jump.velocity.z);
      const along = Math.atan2(jump.velocity.y - GRAVITY * flight.time, level);
      const pitch = MathUtils.lerp(MathUtils.clamp(along, -animal.jump.landPitch, animal.jump.rearUp), -animal.jump.landPitch, reach);
      aim.setY(0).normalize().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
      air.forward.lerp(aim, turn * 2).normalize();
      air.up.addScaledVector(air.forward, -air.up.dot(air.forward)).normalize();
    } else {
      air.forward.lerp(aim, turn).addScaledVector(air.up, -air.forward.dot(air.up)).normalize();
    }
    setFlying();
    const speed = jump ? jump.velocity.length() : velocity.length();
    footwork.fly(dt, flying.front, true, false, animal.jump.reachTime, speed);
    footwork.fly(dt, flying.rear, false, true, animal.jump.reachTime, speed);
    if (jump) {
      if (flight.time >= jump.duration) {
        const at = jumpPathPoint(jump, jump.duration, new Vector3());
        const arrival = jump.velocity.clone().setY(jump.velocity.y - GRAVITY * jump.duration);
        land(at, flight.up, flight.forward, arrival);
      }
      return;
    }
    const below = surface.groundBelow(air.center, height);
    if (velocity.y <= 0 && below !== null && air.center.y - below <= height) {
      impact.hit(-velocity.y);
      land(air.center.clone().setY(below + height), UP, velocity.clone(), velocity);
    }
  };

  const fullSpeed = (share: number): number => chargedSpeed(state.isSprinting ? animal.mover.sprintJumpSpeed : animal.mover.jumpSpeed, share);

  const jumpTo = (point: Vector3, normal: Vector3, share: number): JumpPath | null => {
    if (body.isAirborne) return null;
    const target = point.clone().addScaledVector(normal, height);
    const most = fullSpeed(share);
    return planJumpPath(surface, center, target, most + state.movingSpeed, height * 0.65);
  };

  const release = (target: { point: Vector3; normal: Vector3 } | null): void => {
    if (!charge.isHeld) return;
    const share = charge.take();
    if (body.isAirborne) return;
    const jump = target && jumpTo(target.point, target.normal, share);
    if (jump) {
      takeOff(jump, target.normal, jump.velocity.clone().setY(0).normalize());
      return;
    }
    // no target in reach: a leap ahead as far as it carries
    const toward = target ? target.point.clone().sub(center) : forward.clone();
    toward.addScaledVector(up, -toward.dot(up)).normalize();
    velocity.copy(toward).multiplyScalar(state.movingSpeed).add(toward.clone().add(up).setLength(fullSpeed(share) * LEAP_SHARE));
    takeOff(null, UP, toward.clone().setY(0).normalize());
  };

  return {
    fly,
    jumpTo,
    release,
    /** drops, moving at `from` */
    drop: (from: Vector3, travel: Vector3): void => {
      velocity.copy(from);
      takeOff(null, UP, travel);
    },
    /** leaves a wall or ceiling and drops */
    letGo: (): void => {
      if (body.isAirborne || up.y >= FLOOR) return;
      charge.cancel();
      velocity.copy(up).multiplyScalar(LET_GO_SPEED);
      takeOff(null, UP, forward);
    },
    /** the floating origin moved by (x, z): what a leap keeps in world coordinates */
    shift(x: number, z: number): void {
      for (const point of [air.center, flying.front.point, flying.rear.point, stance.front.point, stance.rear.point, flight.path?.from]) {
        if (!point) continue;
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
