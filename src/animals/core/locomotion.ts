/**
 * An animal moving through a world: the body path carries shoulders and hips over any surface, the footwork places the
 * paws, and this poses the skeleton over both with its gaits and the movement of its back.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { CreaturePerception } from '../../core/creature';
import { cadenceFor } from '../../core/gait';
import { createAbsorber } from '../../core/absorber';
import { jumpPathPoint, planJumpPath, type JumpPath } from '../../core/jump';
import { createSurface } from '../../core/surface';
import { GRAVITY } from '../../shared/constants';
import type { AnimalMotion } from '../shared/animal-motion';
import { groupOf, type SkeletonDefinition } from '../shared/skeleton-definition';
import { computeBackMotion, computeCurve, computeIdleTail, computeRunMotion, computeTail } from './back';
import { createBodyPath, createGirdle, type Girdle } from './body-path';
import { createFootwork, mountHeight, steepness, type FootDefinition } from './footwork';
import { createSpineChain } from './spine-chain';
import { computePose, levelPitch, measureGroundOffset, type JointAngles, type Segment, type SegmentPose } from './skeleton';

export interface MoveInput {
  /** wanted movement as if on the floor, world x/z, length 0..1 */
  x: number;
  z: number;
  isSprinting?: boolean;
}

const RADIANS = Math.PI / 180;
const LATERAL = new Vector3(1, 0, 0);
const FORWARD = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);
/** longest simulated step, seconds, and the longest frame caught up on */
const TICK = 1 / 120;
const MAX_FRAME = 0.1;
/** fastest an upper bone of a leg swings, radians per second: a folded leg would whip around */
const BONE_SWING = 24;
/** how hard it brakes before a paw it has to wait for, meters per second squared */
const BRAKE = 3;
/** seconds the digits take to close around what they hold, and a paw to lie onto a new surface */
const GRASP_TIME = 0.15;
/** most a digit seeking the surface stretches back and closes, the steps it searches in, radians, and its speed per second */
const CURL_BACK = Math.PI / 4;
const CURL = Math.PI / 2;
const CURL_STEP = Math.PI / 10;
const CURL_SPEED = 3;
/** seconds from how a digit lies on the floor to how it reaches out to hold */
const OPEN_TIME = 0.65;
/** how far gripping toes turn into the surface, against their length along it */
const TOE_CURL = 0.7;
/** share of the back's rounding the hips take up, so the shoulders do not sink with it */
const HIP_SHARE = 0.9;
/** order of the legs: pair by pair, left before right */
const NAMES = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'] as const;
/** a surface leaning further than this (vertical part of its normal) counts as climbed */
const FLOOR = 0.7;
/** above this the body counts as on the floor and a held direction means the world's again */
const LEVEL = 0.95;
/** jump speed with no charge, as a share of the full one */
const MIN_POWER = 0.35;
/** how fast a falling or flying body turns to where it lands, per second */
const RIGHTING = 8;
/** fastest shoulders and hips pitch against each other, radians per second */
const SPINE_SPEED = 3.5;

function findChain(segments: readonly Segment[], side: 'Left' | 'Right', isFront: boolean): Paw['chain'] {
  const find = (name: string) => segments.findIndex((s) => s.id === `${name}${side}`);
  return isFront
    ? { blade: find('shoulderBlade'), upper: find('upperArm'), lower: find('forearm'), meta: find('metacarpus'), toes: find('frontToes') }
    : { upper: find('thigh'), lower: find('shank'), meta: find('metatarsus'), toes: find('hindToes') };
}

function add(a: JointAngles[string], b: NonNullable<JointAngles[string]>): NonNullable<JointAngles[string]> {
  const sum = { ...a };
  for (const key of ['bend', 'twist', 'side', 'slide'] as const) {
    if (b[key] !== undefined) sum[key] = (sum[key] ?? 0) + b[key];
  }
  return sum;
}

export interface Paw {
  name: (typeof NAMES)[number];
  /** skeleton indices from the mount down */
  chain: { blade?: number; upper: number; lower: number; meta: number; toes: number };
  isFront: boolean;
  /** toe joint at rest, in body space: left, forward */
  rest: { x: number; z: number; height: number };
  /** where the toe joint is, world */
  point: Vector3;
  isSwinging: boolean;
  /** the surface under it */
  normal: Vector3;
  /** claws out, holding on around a steep surface */
  isGripping: boolean;
  /** how far the claws are out, 0..1 */
  claws: number;
}

export interface LocomotionOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: SkeletonDefinition;
  /** how this animal moves */
  animal: AnimalMotion;
  segments: readonly Segment[];
  position?: Vector3;
}

export function createLocomotion({ rapier, world, definition, animal, segments, position: start = new Vector3() }: LocomotionOptions) {
  // the rest pose on level ground, root above the origin: all offsets are taken from it
  const pitch = levelPitch(segments);
  const restPose = computePose(segments, {}, new Vector3(0, definition.rootHeight, 0), new Quaternion().setFromAxisAngle(LATERAL, pitch));
  const lift = measureGroundOffset(segments, restPose, () => 0);
  const rootHeight = definition.rootHeight + lift;
  /** of the body path over the surface */
  const height = rootHeight * animal.mover.stance;

  const chains = NAMES.map((name) => findChain(segments, name.endsWith('Left') ? 'Left' : 'Right', name.startsWith('front')));
  const restAt = (index: number) => restPose[index]!.start.clone().setY(restPose[index]!.start.y + lift);
  const frontZ = restAt(chains[0]!.toes).z;
  const hindZ = restAt(chains[2]!.toes).z;
  const feet = chains.map((chain, i): FootDefinition => {
    const toe = restAt(chain.toes);
    const mount = restAt(chain.upper);
    const girdleZ = i < 2 ? frontZ : hindZ;
    return {
      isFront: i < 2,
      side: i % 2 === 0 ? 1 : -1,
      rest: { x: toe.x, z: toe.z - girdleZ, height: segments[chain.toes]!.definition.thickness[0] },
      mount: new Vector3(mount.x, mount.y - animal.mover.squat - height, mount.z - girdleZ),
      length: [chain.upper, chain.lower, chain.meta].reduce((sum, bone) => sum + segments[bone]!.definition.length, 0),
    };
  });
  /** shoulders and hips from their girdles, the middle of both sides */
  const [shoulders, hips] = [feet[0]!.mount, feet[2]!.mount].map((mount) => mount.clone().setX(0)) as [Vector3, Vector3];

  const surface = createSurface(rapier, world);
  const path = createBodyPath({ surface, height, length: frontZ - hindZ, rounding: animal.mover.rounding, stepOver: animal.mover.stepOver });
  const footwork = createFootwork(surface, feet, height, animal.mover);

  const ground = surface.groundBelow(start, 2) ?? start.y;
  path.reset(new Vector3(start.x, ground + height, start.z + (frontZ - hindZ) / 2), UP, FORWARD);
  footwork.place(path.front, path.rear);

  const paws: Paw[] = NAMES.map((name, i) => {
    const foot = footwork.feet[i]!;
    return {
      name,
      chain: chains[i]!,
      isFront: i < 2,
      rest: { x: feet[i]!.rest.x, z: restAt(chains[i]!.toes).z, height: feet[i]!.rest.height },
      point: foot.point,
      normal: foot.normal,
      get isSwinging() {
        return foot.isSwinging;
      },
      get isGripping() {
        return foot.isGripping;
      },
      get claws() {
        return grasps[i]!.claws;
      },
    };
  });

  const center = new Vector3();
  /** of the whole body: from the hips to the shoulders, and away from the surfaces under both */
  const forward = new Vector3(0, 0, 1);
  const up = new Vector3(0, 1, 0);
  const frame = new Quaternion();
  const position = new Vector3();
  let heading = 0;
  const basis = new Matrix4();
  const side = new Vector3();
  /** the girdles in the air: rigid with the body */
  const flying = { front: createGirdle(), rear: createGirdle() };
  let isAirborne = false;
  /** how far the girdles were from the ground's when it touched down: given up while the hind legs come down */
  const touched = [createGirdle(), createGirdle()] as const;
  const settling = [createGirdle(), createGirdle()] as const;
  let settle: number | null = null;
  const girdles = (): readonly [Girdle, Girdle] => {
    if (isAirborne) return [flying.front, flying.rear];
    if (settle === null) return [path.front, path.rear];
    const left = 1 - MathUtils.smoothstep(settle / animal.jump.hindTime, 0, 1);
    for (const [i, ground] of [path.front, path.rear].entries()) {
      const shown = settling[i]!;
      const before = touched[i]!;
      shown.point.copy(ground.point).addScaledVector(before.point, left);
      shown.up.copy(ground.up).lerp(before.up, left).normalize();
      shown.forward.copy(ground.forward).lerp(before.forward, left).normalize();
    }
    return settling;
  };
  const read = () => {
    const [front, rear] = girdles();
    center.addVectors(front.point, rear.point).multiplyScalar(0.5);
    forward.subVectors(front.point, rear.point).normalize();
    up.addVectors(front.up, rear.up);
    up.addScaledVector(forward, -up.dot(forward));
    if (up.lengthSq() < 1e-6) up.copy(rear.up);
    up.normalize();
    frame.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, forward), up, forward));
    position.copy(center).addScaledVector(up, -animal.mover.squat);
    // straight up a wall there is no compass direction: the last one stands
    if (Math.hypot(forward.x, forward.z) > 0.3) heading = Math.atan2(forward.x, forward.z);
  };
  read();

  /** body space of a held direction: turns with every surface taken */
  const control = new Quaternion();
  const carried = new Quaternion();
  let movingSpeed = 0;
  let runSpeed: number = animal.run.speed;
  let cycle = 0;
  /** 0 walk, 1 trot, 2 gallop, and between; changes no faster than the paws can follow */
  let blend = 0;
  let curving = 0;
  let unsupported = 0;
  let isCharging = false;
  let power = 0;
  /** how far it is gathered, 0..1: unwinds as it springs, not at once */
  let coil = 0;
  const absorber = createAbsorber();
  /** per paw, eased: how far its digits are closed, 0..1, and the surface it lies on */
  const grasps = NAMES.map((_, i) => ({ hold: 0, claws: 0, normal: footwork.feet[i]!.normal.clone() }));
  const absorbed = new Vector3();
  let isSprinting = false;
  const velocity = new Vector3();
  let flight: { path: JumpPath | null; time: number; up: Vector3; forward: Vector3; push: number } = {
    path: null, time: 0, up: new Vector3(0, 1, 0), forward: new Vector3(0, 0, 1), push: 0,
  };
  /** the girdles as the push off began */
  const stance = { front: createGirdle(), rear: createGirdle() };
  /** from the start of the jump path to where the reared body is */
  const offset = new Vector3();
  const air = { center: new Vector3(), up: new Vector3(), forward: new Vector3() };

  /** nose down of shoulders and hips against the line between them, radians, eased */
  const pitched = { front: 0, rear: 0 };
  /** 0 standing, 1 walking, eased */
  let stir = 0;
  /** degrees per second, eased */
  let turning = 0;
  /** how much the back moves: 0 stiff, 1 as meant */
  let backMotion = 1;
  let isStanding = true;
  let speed = 0;
  /** the tail as counterweight, eased: degrees per segment */
  let tail = { swing: 0, lift: 0 };
  const orientation = new Quaternion().setFromAxisAngle(LATERAL, pitch);
  const lastCenter = center.clone();
  const lastForward = forward.clone();

  const ramp = (value: number, [from, to]: readonly [number, number]) => MathUtils.smoothstep(value, from, to);
  /** a value of the gaits, blended */
  const mix = (of: (index: number) => number) => {
    const low = Math.min(1, Math.floor(blend));
    return of(low) + (of(low + 1) - of(low)) * (blend - low);
  };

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
    settle = null;
    absorber.release();
    curving = 0;
    isAirborne = true;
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
    control.copy(path.tilt);
    carried.copy(path.tilt);
    isAirborne = false;
    unsupported = 0;
    // what it does not run on with, the legs take up
    absorber.hit(arrival.clone().addScaledVector(along, -movingSpeed), height * animal.jump.crouchDepth, animal.jump.absorbTime);
    for (const [i, air] of [flying.front, flying.rear].entries()) {
      const ground = i === 0 ? path.front : path.rear;
      touched[i]!.point.subVectors(air.point, ground.point);
      touched[i]!.up.copy(air.up);
      touched[i]!.forward.copy(air.forward);
    }
    settle = 0;
    footwork.land(path.front, path.rear, animal.jump.secondPawTime, animal.jump.hindTime);
  };

  const axis = new Vector3();
  const aim = new Vector3();
  const drive = new Vector3();
  /** the forepaws are up, the shoulders rise about the hips */
  const pushOff = (dt: number, turn: number): void => {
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
    footwork.tuck(flying.front, true, turn * 2, 0);
    if (share < 1) return;
    air.center.addVectors(flying.front.point, flying.rear.point).multiplyScalar(0.5);
    air.forward.copy(span).normalize();
    air.up.copy(stance.rear.up).applyAxisAngle(axis, rear);
    offset.subVectors(air.center, from);
    flight.push = 0;
    flight.time = 0;
  };

  const fly = (dt: number): void => {
    const turn = 1 - Math.exp(-RIGHTING * dt);
    if (flight.push > 0) {
      pushOff(dt, turn);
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
    footwork.tuck(flying.front, true, turn * 2, reach);
    footwork.tuck(flying.rear, false, turn * 2, reach);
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
      land(air.center.clone().setY(below + height), UP, velocity.clone(), velocity);
    }
  };

  const wanted = new Vector3();
  const cross = new Vector3();
  const walk = (dt: number, input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    const { front } = path;
    wanted.set(input.x, 0, input.z).applyQuaternion(control);
    wanted.addScaledVector(front.up, -wanted.dot(front.up));
    let turned = 0;
    if (strength > 0 && wanted.lengthSq() > 1e-6) {
      const difference = Math.atan2(cross.crossVectors(front.forward, wanted).dot(front.up), front.forward.dot(wanted));
      const most = animal.mover.turnRate * RADIANS * dt;
      turned = MathUtils.clamp(difference, -most, most);
      path.turn(turned);
    }
    // landing, the paws come down narrow: the curve takes them out only once all are down
    const tightness = settle === null ? Math.min(1, Math.abs(turned) / (animal.mover.turnRate * RADIANS * dt)) : 0;
    curving += (tightness - curving) * Math.min(1, 6 * dt);
    // the shoulders set the pace: once they are over a ledge it walks on
    const isSteep = path.front.up.y < FLOOR;
    const flat = isSprinting ? runSpeed : animal.walk.speed;
    const isPulling = isSprinting || footwork.isHooked(path.front);
    const fastest = isSteep ? (isPulling ? animal.mover.climbSprintSpeed : animal.mover.climbSpeed) : flat;
    // slower and slower toward where a paw would tear off, so it comes to wait there without a jolt
    const room = footwork.room(path.front, path.rear, path.front.forward);
    const goal = Math.min(isCharging && !strength ? 0 : strength * fastest, Math.sqrt(2 * BRAKE * room));
    const most = (isSprinting ? animal.run.acceleration : animal.walk.acceleration * 2) * dt;
    movingSpeed += MathUtils.clamp(goal - movingSpeed, -Math.max(most, BRAKE * dt), most);
    if (isSteep) movingSpeed = Math.min(movingSpeed, fastest);
    path.move(Math.min(movingSpeed * dt, room));
    // the held direction goes along with the surface; on the floor it is the world's again
    control.premultiply(carried.clone().invert().premultiply(path.tilt));
    carried.copy(path.tilt);
    if (path.front.up.y > LEVEL) control.slerp(new Quaternion(), 1 - Math.exp(-6 * dt));

    const phases = NAMES.map((name) => mix((i) => animal.gaits[i]!.phases[name]));
    const gait = {
      ...animal.walk.gait,
      swingFraction: mix((i) => animal.gaits[i]!.swingFraction),
      stepHeight: mix((i) => animal.gaits[i]!.stepHeight),
      maxStride: animal.mover.maxStride,
    };
    const isMoving = movingSpeed > 0.02 || Math.abs(turned) > 1e-3;
    const cadence = cadenceFor(gait, movingSpeed);
    if (isMoving || footwork.feet.some((foot) => foot.isSwinging)) cycle += cadence * dt;
    footwork.update(dt, path.front, path.rear, {
      cycle, phases, gait, cadence, speed: movingSpeed, isMoving, isSprinting,
      curving: curving * MathUtils.lerp(animal.mover.turnSpread.still, 1, ramp(movingSpeed, [0, animal.mover.turnSpread.fullSpeed])),
    });

    unsupported = path.isSupported() ? 0 : unsupported + dt;
    if (unsupported > animal.mover.fallAfter) {
      velocity.copy(forward).multiplyScalar(movingSpeed * 0.3);
      takeOff(null, UP, forward.clone().setY(0).lengthSq() > 0.01 ? forward.clone().setY(0).normalize() : up.clone().negate().setY(0).normalize());
    }
  };

  const step = (dt: number, input: MoveInput): void => {
    const wantedGait = ramp(movingSpeed, animal.run.toTrot) + ramp(movingSpeed, animal.run.toGallop);
    blend += MathUtils.clamp(wantedGait - blend, -animal.run.shift * dt, animal.run.shift * dt);
    absorber.step(dt);
    if (isCharging) power = Math.min(1, power + dt / animal.jump.chargeTime);
    coil = isCharging ? 1 - (1 - power) ** 2 : Math.max(0, coil - dt / animal.jump.pushTime);
    if (settle !== null && (settle += dt) >= animal.jump.hindTime) settle = null;
    if (isAirborne) fly(dt);
    else walk(dt, input);
    read();
    for (const [i, { isSwinging, isGripping, normal }] of footwork.feet.entries()) {
      const grasp = grasps[i]!;
      const most = dt / GRASP_TIME;
      const hold = isSwinging ? 0 : isGripping ? 1 : MathUtils.clamp(1 - normal.y, 0, 1);
      grasp.hold += MathUtils.clamp(hold - grasp.hold, -most, most);
      grasp.claws += MathUtils.clamp((isGripping ? 1 : 0) - grasp.claws, -most, most);
      grasp.normal.lerp(normal, Math.min(1, most)).normalize();
    }
    const [front, rear] = girdles();
    for (const [end, girdle] of [['front', front], ['rear', rear]] as const) {
      const wanted = Math.atan2(-girdle.forward.dot(up), girdle.forward.dot(forward));
      pitched[end] += MathUtils.clamp(wanted - pitched[end], -SPINE_SPEED * dt, SPINE_SPEED * dt);
    }
  };

  const update = (dt: number, input: MoveInput) => {
    isSprinting = input.isSprinting ?? false;
    if (dt <= 0) return;
    elapsed += Math.min(dt, MAX_FRAME);
    age += Math.min(dt, MAX_FRAME);
    // all of the frame, in equal steps: kept back, the rest would make frames move unevenly
    const frame = Math.min(dt, MAX_FRAME);
    const count = Math.ceil(frame / TICK - 1e-6);
    for (let i = 0; i < count; i++) step(frame / count, input);
    const share = 1 - Math.exp(-animal.back.ease * dt);
    const before = speed;
    speed += (center.distanceTo(lastCenter) / dt - speed) * Math.min(1, share * 3);
    const turned = Math.atan2(new Vector3().crossVectors(lastForward, forward).dot(up), lastForward.dot(forward));
    turning += (turned / RADIANS / dt - turning) * share;
    lastCenter.copy(center);
    lastForward.copy(forward);
    isStanding = speed < 0.05 && !paws.some((paw) => paw.isSwinging);
    stir += ((isStanding ? 0 : 1) - stir) * share;
    const { most, ease, swing, brake } = animal.back.counter;
    const eased = 1 - Math.exp(-ease * dt);
    const clamp = (value: number) => Math.min(most, Math.max(-most, value));
    const pull = turning * RADIANS * Math.max(0, speed - animal.walk.speed);
    tail = {
      swing: tail.swing + (clamp(pull * swing) - tail.swing) * eased,
      lift: tail.lift + (clamp(((before - speed) / dt) * brake) - tail.lift) * eased,
    };
  };

  const jumpTo = (point: Vector3, normal: Vector3, share: number): JumpPath | null => {
    if (isAirborne) return null;
    const target = point.clone().addScaledVector(normal, height);
    const most = (isSprinting ? animal.mover.sprintJumpSpeed : animal.mover.jumpSpeed) * MathUtils.lerp(MIN_POWER, 1, share);
    return planJumpPath(surface, center, target, most + movingSpeed, height * 0.65);
  };

  const release = (target: { point: Vector3; normal: Vector3 } | null): void => {
    if (!isCharging) return;
    const share = power;
    isCharging = false;
    power = 0;
    if (isAirborne) return;
    const jump = target && jumpTo(target.point, target.normal, share);
    if (jump) {
      takeOff(jump, target.normal, jump.velocity.clone().setY(0).normalize());
      return;
    }
    // no target in reach: a leap ahead as far as it carries
    const most = (isSprinting ? animal.mover.sprintJumpSpeed : animal.mover.jumpSpeed) * MathUtils.lerp(MIN_POWER, 1, share);
    const toward = target ? target.point.clone().sub(center) : forward.clone();
    toward.addScaledVector(up, -toward.dot(up)).normalize();
    velocity.copy(toward).multiplyScalar(movingSpeed).add(toward.clone().add(up).setLength(most * 0.75));
    takeOff(null, UP, toward.clone().setY(0).normalize());
  };

  /** bones past the toe joint, posed on top of the laid legs */
  const laid = new Set(chains.flatMap(({ blade, upper, lower, meta, toes }) => [blade, upper, lower, meta, toes]));
  const metas = new Set(chains.map((chain) => chain.meta));
  const isOnFoot = (i: number): boolean => i >= 0 && (metas.has(i) || isOnFoot(segments[i]!.parent));
  const digits = new Set(segments.flatMap((s, i) => (!laid.has(i) && isOnFoot(s.parent) ? [i] : [])));
  const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));

  const neck = segments.filter((s) => s.definition.part === 'neck').map((s) => s.definition);
  const tailCount = segments.filter((s) => s.definition.part === 'tail').length;
  const chain = createSpineChain(segments, new Set(['neck', 'head', 'tail']), world, animal.spine);
  /** simulated since the last pose, and since it was put down, seconds */
  let elapsed = 0;
  let age = 0;

  /** lays a skeleton segment from `start` to `end`, keeping its turn about itself */
  const lay = (pose: SegmentPose, start: Vector3, end: Vector3): SegmentPose => {
    const along = new Vector3(0, 1, 0).applyQuaternion(pose.orientation);
    const turn = new Quaternion().setFromUnitVectors(along, new Vector3().subVectors(end, start).normalize());
    return { start: start.clone(), end: end.clone(), orientation: turn.multiply(pose.orientation) };
  };

  /**
   * Knee and hock of a leg from `hip` toward `target` with bones of `first` and `second` length, the knee on the side
   * `elbow` points to.
   */
  const bendLeg = (hip: Vector3, target: Vector3, elbow: Vector3, first: number, second: number): [Vector3, Vector3] => {
    const way = target.clone().sub(hip);
    const distance = MathUtils.clamp(way.length(), Math.abs(first - second) + 1e-3, (first + second) * 0.999);
    way.normalize();
    const out = elbow.addScaledVector(way, -elbow.dot(way)).normalize();
    const along = (first ** 2 - second ** 2 + distance ** 2) / (2 * distance);
    const knee = hip.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, first ** 2 - along ** 2)));
    return [knee, hip.clone().addScaledVector(way, distance)];
  };

  /** where the two upper bones of each leg pointed last, in body space */
  const swung = NAMES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  const inverse = new Quaternion();
  const easing = new Quaternion();
  /** the direction of `bone` in the world, swung on from `held` no faster than `BONE_SWING` */
  const damp = (held: Vector3, bone: Vector3): Vector3 => {
    const aim = bone.applyQuaternion(inverse.copy(frame).invert()).normalize();
    const angle = held.lengthSq() > 0 ? held.angleTo(aim) : 0;
    const most = BONE_SWING * elapsed;
    if (angle > most) held.applyQuaternion(easing.setFromUnitVectors(held, aim).slerp(new Quaternion(), 1 - most / angle));
    else held.copy(aim);
    return held.clone().applyQuaternion(frame);
  };
  /** the skeleton over the core: trunk, head and tail move as a cat's, the legs hang on it and reach for the core's paws */
  const pose = (posed: JointAngles = {}): SegmentPose[] => {
    // what is set for a chain holds for each of its segments
    const body = Object.fromEntries(
      segments.flatMap(({ definition: { name } }) => {
        const own = posed[name] ?? posed[groupOf(name)];
        return own && !isLeg.has(name) ? [[name, own]] : [];
      }),
    );
    const walkShare = Math.max(0, 1 - blend);
    const motion = computeBackMotion(animal, tailCount, cycle, (walkShare * stir * backMotion) / (1 + Math.abs(turning) / animal.back.turnCalm));
    const curve = computeCurve(animal.back, tailCount, turning * backMotion);
    const run = computeRunMotion(animal, cycle, blend);
    const [front, rear] = girdles();
    const limit = animal.mover.spineBend * RADIANS;
    const hipPitch = MathUtils.clamp(pitched.rear, -limit, limit);
    const bend = MathUtils.clamp(pitched.front - hipPitch, -2 * limit, 2 * limit) / RADIANS / 2;
    // rounded while it gathers itself
    const gathered = coil * animal.jump.crouchBend;
    const swayed = frame.clone()
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, hipPitch))
      .multiply(orientation)
      .multiply(new Quaternion().setFromAxisAngle(UP, (motion.yaw + curve.yaw) * -RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, motion.roll * RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, (run.pitch * backMotion - gathered * HIP_SHARE) * RADIANS));
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(body)) moved[name] = { ...own };
    for (const [name, own] of Object.entries(motion.angles)) moved[name] = add(moved[name], own);
    for (const [name, own] of Object.entries(computeTail(tailCount, tail.swing, tail.lift + coil * animal.jump.tailLift))) moved[name] = add(moved[name], own);
    for (const [name, own] of Object.entries(run.angles)) moved[name] = add(moved[name], { bend: own.bend * backMotion });
    for (const [name, own] of Object.entries(computeIdleTail(animal.back, tailCount, age, 1 - stir))) moved[name] = add(moved[name], own);
    // the tail is the end of the spine: it carries the curve of the back on
    const flex = (run.angles.lowerBack.bend * backMotion + gathered) * animal.back.tail.follow;
    for (let i = 1; i <= animal.back.tail.followSegments; i++) moved[`tail${i}`] = add(moved[`tail${i}`], { bend: flex });
    for (const [name, own] of Object.entries(curve.angles)) {
      // the neck shares its bend among its segments
      const names = name === 'neck' ? neck.map((s) => s.name) : [name];
      for (const each of names) moved[each] = add(moved[each], { side: own.side / names.length });
    }
    // the back bends from the hips to the shoulders
    for (const name of ['lowerBack', 'chest']) moved[name] = add(moved[name], { bend });
    for (const [name, share] of [['lowerBack', 1], ['chest', 0.5]] as const) {
      moved[name] = add(moved[name], { bend: gathered * share });
    }
    // the hips sit on their girdle, the trunk points at the shoulders over theirs
    const jointAt = (girdle: Girdle, mount: Vector3) =>
      new Vector3(mount.x, mountHeight(mount, girdle.up, height, animal.mover), mount.z)
        .applyMatrix4(basis.makeBasis(side.crossVectors(girdle.up, girdle.forward), girdle.up, girdle.forward))
        .add(girdle.point);
    const hipGoal = jointAt(rear, hips);
    const shoulderGoal = jointAt(front, shoulders);
    const trial = computePose(segments, moved, new Vector3(), swayed);
    const middleOf = (pose: readonly SegmentPose[], i: number) => pose[chains[i]!.upper]!.start.clone().add(pose[chains[i + 1]!.upper]!.start).multiplyScalar(0.5);
    const hipNow = middleOf(trial, 2);
    const align = new Quaternion().setFromUnitVectors(middleOf(trial, 0).sub(hipNow).normalize(), shoulderGoal.sub(hipGoal).normalize());
    swayed.premultiply(align);
    // a dip as it gathers itself and lands, and the bounce of the gait
    const dip = height * animal.jump.crouchDepth * coil;
    absorber.offset(absorbed);
    const root = hipGoal.clone().sub(hipNow.applyQuaternion(align)).addScaledVector(up, (motion.rise + run.rise * stir) - dip).add(absorbed);
    const posedSkeleton = computePose(segments, moved, root, swayed);
    paws.forEach((paw) => {
      const { blade, upper, lower, meta, toes } = paw.chain;
      // the shoulder blade swings toward the paw without stretching
      if (blade !== undefined) {
        const { start: withers, end } = posedSkeleton[blade]!;
        const mount = posedSkeleton[upper]!.start;
        const tip = mount.clone().lerp(paw.point, 0.1).sub(withers).setLength(withers.distanceTo(end)).add(withers);
        posedSkeleton[blade] = lay(posedSkeleton[blade]!, withers, tip);
      }
      const hip = blade === undefined ? posedSkeleton[upper]!.start : posedSkeleton[blade]!.end;
      const [first, second, last] = [upper, lower, meta].map((bone) => segments[bone]!.definition.length) as [number, number, number];
      const restOf = (from: number, to: Vector3) => to.clone().sub(restPose[from]!.start).applyQuaternion(frame);
      // wrist or hock stands over the toes as at rest, unless the leg cannot reach that far
      const ankle = restOf(meta, restPose[meta]!.end).negate().add(paw.point);
      const reach = (first + second) * 0.99;
      if (ankle.distanceTo(hip) > reach) {
        ankle.sub(hip).setLength(reach).add(hip);
        ankle.sub(paw.point).setLength(last).add(paw.point);
      }
      // the knee stays on the side it has at rest, however far the leg spreads
      // elbows point back and knees ahead, in the plane along the body, however far the leg spreads
      const lateral = LATERAL.clone().applyQuaternion(frame);
      const outward = lateral.clone().multiplyScalar(paw.name.endsWith('Left') ? 1 : -1).addScaledVector(up, 0.8);
      const pole = animal.mover.isSprawled
        ? outward
        : lateral.cross(ankle.clone().sub(hip)).multiplyScalar(paw.isFront ? 1 : -1).normalize()
          .lerp(outward.normalize(), animal.mover.climbSprawl * steepness(up));
      const [bent, reached] = bendLeg(hip, ankle, pole, first, second);
      const own = swung[NAMES.indexOf(paw.name)]!;
      const knee = damp(own.upper, bent.clone().sub(hip)).multiplyScalar(first).add(hip);
      const hock = damp(own.lower, reached.sub(bent)).multiplyScalar(second).add(knee);
      const foot = paw.point.clone().sub(hock).setLength(last).add(hock);
      posedSkeleton[upper] = lay(posedSkeleton[upper]!, hip, knee);
      posedSkeleton[lower] = lay(posedSkeleton[lower]!, knee, hock);
      posedSkeleton[meta] = lay(posedSkeleton[meta]!, hock, foot);
      // toes lie flat on the surface, pointing ahead; gripping, they curl into it
      const { claws, normal } = grasps[NAMES.indexOf(paw.name)]!;
      const along = forward.clone();
      along.addScaledVector(normal, -along.dot(normal));
      if (along.lengthSq() < 1e-6) along.copy(up);
      along.normalize();
      along.addScaledVector(normal, -TOE_CURL * claws).normalize();
      const tip = along.multiplyScalar(segments[toes]!.definition.length).add(foot!);
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, foot!, tip);
    });
    // flat on the floor; the steeper the surface, the tighter they close
    const grip: Record<string, NonNullable<JointAngles[string]>> = {};
    paws.forEach((paw) => {
      const side = paw.name.endsWith('Left') ? 'Left' : 'Right';
      const { hold } = grasps[NAMES.indexOf(paw.name)]!;
      const { tips, thumb } = animal.walk.grip;
      const toes = paw.isFront ? 'frontTips' : 'hindTips';
      const thumbs = paw.isFront ? ['thumb', 'thumbTip'] : ['hindThumb', 'hindThumbTip'];
      const own = [
        ...segments.filter((s) => s.sign === (side === 'Left' ? 1 : -1) && groupOf(s.definition.name) === toes).map((s) => [s.id, tips] as const),
        ...thumbs.map((name) => [`${name}${side}`, thumb] as const),
      ];
      for (const [id, bend] of own) {
        grip[id] = add(posed[groupOf(id.replace(/(Left|Right)$/, ''))], { bend: bend * hold });
      }
    });
    const shaped = computePose(segments, grip, root, swayed, posedSkeleton, digits);
    layOn(shaped);
    const result = chain.update(shaped, elapsed, up);
    elapsed = 0;
    return result;
  };

  /** the paw each pad and digit belongs to, parents before their children */
  const pawOf = new Map(
    [...digits, ...chains.map((chain) => chain.toes)].sort((a, b) => a - b).map((i) => {
      let above = segments[i]!.parent;
      while (!metas.has(above)) above = segments[above]!.parent;
      return [i, chains.findIndex((chain) => chain.meta === above)] as const;
    }),
  );
  const own = new Vector3();
  const open = new Vector3();
  const hinge = new Vector3();
  const reached = new Vector3();
  const openness = new Map<number, number>();
  /** how far each digit is turned toward the surface, radians */
  const curls = new Map<number, number>();
  /**
   * On what is steep every finger, toe and thumb reaches ahead and then closes until its end touches the surface,
   * however that is shaped.
   */
  const layOn = (poses: SegmentPose[]): void => {
    /** where the segments moved so far ended before */
    const before = new Map<number, { end: Vector3; turn: Quaternion }>();
    for (const [i, paw] of pawOf) {
      const { hold, normal } = grasps[paw]!;
      const share = hold * steepness(normal);
      // opens and closes at its own pace: from a fist to stretched out is a long way
      const step = elapsed / OPEN_TIME;
      const opened = MathUtils.clamp(share, (openness.get(i) ?? 0) - step, (openness.get(i) ?? 0) + step);
      openness.set(i, opened);
      if (opened < 0.01) {
        curls.delete(i);
        continue;
      }
      const { parent, definition } = segments[i]!;
      const pose = poses[i]!;
      const above = poses[parent]!;
      own.subVectors(pose.end, pose.start).normalize();
      // what hangs on a segment already moved goes with its end
      const moved = before.get(parent);
      const start = moved ? pose.start.clone().add(above.end).sub(moved.end) : pose.start.clone();
      // and turns with it, so a tip keeps its lie against its base; a base on the pad points ahead like the pad
      const turned = moved?.turn.clone() ?? new Quaternion();
      open.copy(own).applyQuaternion(turned);
      if (parent === chains[paw]!.toes) {
        // by the angle the skeleton has between them; fingers curled back under the hand come round on top of it
        let unrolled = definition.direction - segments[parent]!.definition.direction;
        if (unrolled < -90) unrolled += 360;
        const axis = LATERAL.clone().applyQuaternion(pose.orientation.clone().premultiply(turned));
        const opening = new Quaternion().setFromAxisAngle(axis, unrolled * RADIANS * opened);
        open.applyQuaternion(opening);
        turned.premultiply(opening);
      }
      // the digit's own axis: positive closes it, and it stays the same axis wherever the digit points
      hinge.copy(LATERAL).applyQuaternion(pose.orientation).applyQuaternion(turned);
      /** how far the end would be from where it rests on the surface, turned by `turn` toward it */
      const gap = (turn: number): number =>
        surface.distanceTo(reached.copy(open).applyAxisAngle(hinge, turn).multiplyScalar(definition.length).add(start)) -
        definition.thickness[1];
      // the first touch, turning from stretched back toward fully closed; out of reach it closes all the way
      let low = -CURL_BACK;
      let high = low;
      while (high < CURL && gap(high) > 0) {
        low = high;
        high += CURL_STEP;
      }
      for (let step = 0; step < 6; step++) {
        const middle = (low + high) / 2;
        if (gap(middle) > 0) low = middle;
        else high = middle;
      }
      const wanted = Math.min(CURL, (low + high) / 2);
      // it moves there, however the answer leaps from one spot of the surface to the next
      const most = CURL_SPEED * elapsed;
      curls.set(i, MathUtils.clamp(wanted, (curls.get(i) ?? 0) - most, (curls.get(i) ?? 0) + most));
      const curl = new Quaternion().setFromAxisAngle(hinge, curls.get(i)! * opened);
      open.applyQuaternion(curl);
      turned.premultiply(curl);
      before.set(i, { end: pose.end, turn: turned });
      poses[i] = { start, end: start.clone().addScaledVector(open, definition.length), orientation: turned.clone().multiply(pose.orientation) };
    }
  };

  const perception: CreaturePerception = {
    feet: paws.map((paw) => ({ isTouching: true, point: paw.point, normal: paw.normal, foothold: paw.point })),
    body: { distance: Infinity },
    ahead: null,
    impact: null,
    rays: [],
  };

  return {
    paws: paws as readonly Paw[],
    /** the trunk, at the height the legs carry it */
    position: position as Readonly<Vector3>,
    /** the middle of the body */
    center: center as Readonly<Vector3>,
    /** away from the surfaces it holds */
    up: up as Readonly<Vector3>,
    get heading() {
      return heading;
    },
    get isStanding() {
      return isStanding;
    },
    pose,
    /** nose down of the front and the rear half of the back against the surfaces, radians */
    get spine(): readonly [number, number] {
      const [front, rear] = girdles();
      const surfaceUp = front.up.clone().add(rear.up).normalize();
      const slope = -Math.asin(MathUtils.clamp(forward.dot(surfaceUp), -1, 1));
      const half = (pitched.front - pitched.rear) / 2;
      return [slope + half, slope - half];
    },
    /** what the movement has of the animal, for the debug view */
    get physics() {
      return {
        body: { position: center, orientation: frame, size: [0.42, 0.42, frontZ - hindZ] as const },
        legs: paws.map((paw, i) => {
          const [front, rear] = girdles();
          const girdle = i < 2 ? front : rear;
          return [girdle.point, paw.point];
        }),
        perception,
      };
    },
    setDebug(isOn: boolean): void {
      surface.record(isOn ? perception.rays : null);
    },
    setBackMotion(amount: number): void {
      backMotion = amount;
    },
    /** 0 walk, 1 trot, 2 gallop, and between */
    get gait() {
      return blend;
    },
    get speed() {
      return speed;
    },
    /** meters per second when sprinting */
    setRunSpeed(value: number): void {
      runSpeed = value;
    },
    get isAirborne() {
      return isAirborne;
    },
    get isClimbing() {
      return !isAirborne && up.y < FLOOR;
    },
    /** holds the jump key: builds up power */
    charge(): void {
      if (!isAirborne) isCharging = true;
    },
    cancelCharge(): void {
      isCharging = false;
      power = 0;
    },
    canJump(point: Vector3, normal: Vector3): boolean {
      return jumpTo(point, normal, isCharging ? power : 1) !== null;
    },
    /** lets go of the jump key: jumps onto the target, or as far toward it as it can */
    release(point?: Vector3 | null, normal?: Vector3): void {
      release(point && normal ? { point, normal } : null);
    },
    update,
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      path.shift(x, z);
      footwork.shift(x, z);
      lastCenter.x -= x;
      lastCenter.z -= z;
      read();
    },
  };
}
