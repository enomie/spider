/** Off the surfaces: pushing off, leaping and falling, and taking hold again. */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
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
/** radians the nose follows the way it flies up or down, at most */
const MOST_PITCH = 0.55;
/** and down, less, so the hind paws do not dip as it lands */
const MOST_DIVE = 0.3;
/** coming down: how far ahead the forepaws reach and the drawn up hind paws sit, in legs */
const REACH_AHEAD = 0.4;
const DRAWN_AHEAD = 0.35;
/** how far under the body the drawn up hind paws hang, in body heights */
const DRAWN_DOWN = 0.7;
/** a fall reaches for the ground from this many body heights */
const REACHING_FROM = 3;
/** how high a hind paw gathering under the body lifts, in legs, and how close to its spot it is set down, in legs */
const GATHER_RISE = 0.2;
const SET = 0.08;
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
  let pending: { share: number; target: { point: Vector3; normal: Vector3 } | null; waited: number; isRearing: boolean; spots: Vector3[] | null } | null = null;
  const tucked = new Vector3();
  const turned = new Quaternion();
  const aimed = new Quaternion();
  const carried = new Vector3();
  const joint = new Vector3();
  const still = new Vector3();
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

  const stopGathering = (): void => {
    pending = null;
    state.hold = null;
  };

  const takeOff = (jump: JumpPath | null, landingUp: Vector3, travel: Vector3): void => {
    air.center.copy(center);
    air.up.copy(up);
    air.forward.copy(forward);
    frameOf(up, forward, turned);
    spin.set(0, 0, 0);
    flight = { path: jump, time: 0, frame: frameOf(landingUp, travel, new Quaternion()) };
    stopGathering();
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

  /**
   * The legs of a flying body: rising, they stretch from the push and hang toward their places; coming down, the
   * forelegs reach for where it lands and the hind legs draw up under it. A hind paw still pushing stays.
   */
  const moveLegs = (dt: number, carry: Vector3, isComingDown: boolean, left: number): void => {
    footwork.feet.forEach((foot, i) => {
      const { isFront, rest, length: leg, mount } = foot.definition;
      const girdle = isFront ? flying.front : flying.rear;
      side.crossVectors(girdle.up, girdle.forward);
      if (!foot.isSwinging) {
        joint.copy(girdle.point).addScaledVector(side, mount.x).addScaledVector(girdle.up, mount.y).addScaledVector(girdle.forward, mount.z);
        if (joint.distanceTo(foot.point) <= leg) return;
      }
      const ahead = !isComingDown ? rest.z : isFront ? mount.z + leg * REACH_AHEAD : rest.z + leg * DRAWN_AHEAD;
      const down = !isComingDown ? height - rest.height : height * (isFront ? 1 : DRAWN_DOWN);
      tucked.copy(girdle.point).addScaledVector(side, rest.x).addScaledVector(girdle.forward, ahead).addScaledVector(girdle.up, -down);
      const ground = isComingDown ? surface.groundBelow(tucked, height, height * 2) : null;
      if (ground !== null) tucked.y = Math.max(tucked.y, ground + rest.height);
      footwork.float(dt, i, tucked, carry, left, ground === null ? null : ground + rest.height);
    });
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
    // nose up as it rises, down as it comes to land
    const rising = jump ? jump.velocity.y - GRAVITY * flight.time : velocity.y;
    const level = jump ? Math.hypot(jump.velocity.x, jump.velocity.z) : Math.hypot(velocity.x, velocity.z);
    const pitch = MathUtils.clamp(Math.atan2(rising, Math.max(level, -rising, rising)), -MOST_DIVE, MOST_PITCH);
    // about to land, it levels for the surface it lands on
    // not before the hind paws are off, or their toes would dip
    const share = MathUtils.smoothstep(flight.time, 0.03, 0.12) * (jump ? 1 - MathUtils.smoothstep(flight.time / jump.duration, 0.5, 0.8) : 1);
    aimed.setFromAxisAngle(side.set(1, 0, 0).applyQuaternion(flight.frame), -pitch * share).multiply(flight.frame);
    turnAirBody(turned, spin, aimed, jump ? jump.duration - flight.time : 1 / RIGHTING, dt, limits);
    air.up.set(0, 1, 0).applyQuaternion(turned);
    air.forward.set(0, 0, 1).applyQuaternion(turned);
    setFlying();
    carried.copy(jump ? jump.velocity : velocity);
    if (jump) carried.y -= GRAVITY * flight.time;
    // past the top of a leap, or falling near the ground
    const isComingDown = flight.time > animal.jump.reachTime && rising < 0 && (!!jump || surface.groundBelow(air.center, height, height * REACHING_FROM) !== null);
    // coming down, they are there as it lands
    moveLegs(dt, carried, isComingDown, isComingDown ? (jump ? jump.duration - flight.time : animal.jump.reachTime) : animal.jump.reachTime - flight.time);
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
    pending = { share, target: target && { point: target.point.clone(), normal: target.normal.clone() }, waited: 0, isRearing: false, spots: null };
  };

  /**
   * A leap comes out of the stride at its moment: the hind paws set down under the body and stay, the forequarters come
   * up off the forepaws, and the braced hind legs push. On a steep surface, and where that moment does not come, the
   * planted limbs push as they are.
   */
  const pushOff = (dt: number): void => {
    if (!pending || body.isAirborne) return;
    const [front, rear] = girdles();
    const limbs = footwork.feet.map(({ point, isSwinging, definition }) => {
      const girdle = definition.isFront ? front : rear;
      return { isFront: definition.isFront, isSwinging, ahead: aim.subVectors(point, girdle.point).dot(girdle.forward) - definition.rest.z };
    });
    const length = footwork.feet.reduce((sum, foot) => sum + foot.definition.length, 0) / footwork.feet.length;
    pending.waited += dt;
    const isLevel = up.y >= FLOOR && pending.waited < GATHER_MOST;
    let pushing = findPushLimbs(limbs, TRAIL * length);
    if (!isLevel) state.hold = null;
    if (isLevel) {
      state.hold = 'hind';
      const hind = limbs.flatMap((limb, i) => (limb.isFront ? [] : [i]));
      const isBraced = hind.every((i) => !limbs[i]!.isSwinging);
      if (!pending.isRearing) {
        const isUnder = hind.every((i) => limbs[i]!.ahead > -GATHERED * length);
        // having gathered once, it goes as soon as both are down
        if (!(isBraced && (isUnder || pending.spots))) {
          // one quick step of both together, to where they will be under the hips
          const isFirst = !pending.spots;
          pending.spots ??= hind.map((i) => {
            const { rest } = footwork.feet[i]!.definition;
            const spot = rear.point.clone().addScaledVector(side.crossVectors(rear.up, rear.forward), rest.x)
              .addScaledVector(rear.forward, rest.z + state.movingSpeed * animal.jump.reachTime);
            const ground = surface.groundBelow(spot, height / 2, height * 2);
            return spot.setY((ground ?? spot.y - height) + rest.height);
          });
          hind.forEach((i, k) => {
            // the one already there waits for the other
            if (!isFirst && !footwork.feet[i]!.isSwinging) return;
            // lifted over its way, down onto the spot
            const spot = pending!.spots![k]!;
            const { point, definition } = footwork.feet[i]!;
            tucked.copy(spot).y += Math.min(Math.hypot(spot.x - point.x, spot.z - point.z), definition.length * GATHER_RISE);
            footwork.float(dt, i, tucked, still, animal.jump.reachTime - pending!.waited, spot.y);
            if (point.distanceTo(spot) <= definition.length * SET) footwork.set(i, spot);
          });
          return;
        }
      }
      pending.isRearing = true;
      state.hold = 'all';
      state.rear = Math.min(1, state.rear + dt / animal.jump.reachTime);
      let isUp = true;
      const gaps = footwork.gaps();
      footwork.feet.forEach((foot, i) => {
        const { isFront, rest, length: leg, mount } = foot.definition;
        if (!isFront) return;
        // drawn up under the shoulder
        tucked.copy(front.point).addScaledVector(side.crossVectors(front.up, front.forward), rest.x)
          .addScaledVector(front.forward, mount.z);
        tucked.y = (surface.groundBelow(tucked, height / 2, height * 2) ?? tucked.y - height) + rest.height + leg * TUCK;
        footwork.float(dt, i, tucked, carried.copy(front.forward).multiplyScalar(state.movingSpeed), animal.jump.reachTime * (1 - state.rear), null);
        isUp &&= gaps[i]! > leg * CLEAR_OF_GROUND;
      });
      // it pushes as it is up, or before the hind legs are left behind
      const isSpent = hind.some((i) => limbs[i]!.ahead < -TRAIL * length);
      if (!(isUp && (state.rear >= 1 || isSpent))) return;
      pushing = hind;
    }
    if (pushing.length === 0) return;
    const { share, target } = pending;
    // braced, the hind legs give all they have
    const strength = isLevel ? 1 : pushShare(pushing.length, limbs.length, LONE_PUSH);
    stopGathering();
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
    /** let go, and not off the ground yet */
    get isGathering(): boolean {
      return !!pending;
    },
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
      stopGathering();
      velocity.copy(up).multiplyScalar(LET_GO_SPEED);
      takeOff(null, WORLD_UP, forward);
    },
    /** the floating origin moved by (x, z): what a leap keeps in world coordinates */
    shift(x: number, z: number): void {
      for (const point of [air.center, flying.front.point, flying.rear.point, flight.path?.from, pending?.target?.point, ...(pending?.spots ?? [])]) {
        if (!point) continue;
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
/** longest it waits for its moment, seconds, and how high over the ground a forepaw is drawn up, in legs */
const GATHER_MOST = 0.8;
const TUCK = 0.35;
/** hind paws no further behind their hips than this share of a leg need no step to gather */
const GATHERED = 0.25;
/** off the ground by this share of its leg a forepaw is up */
const CLEAR_OF_GROUND = 0.08;

