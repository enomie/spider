/**
 * The tiger moving through a world: the body path carries shoulders and hips over any surface, the footwork places the
 * paws, and this poses the skeleton over both with the gaits and the back of a cat.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { CreaturePerception } from '../../core/creature';
import { cadenceFor } from '../../core/gait';
import { jumpPathPoint, planJumpPath, type JumpPath } from '../../core/jump';
import { createSurface } from '../../core/surface';
import { GRAVITY } from '../../shared/constants';
import { TIGER_BACK } from '../shared/tiger-back';
import { TIGER_GAITS, TIGER_RUN } from '../shared/tiger-gaits';
import { TIGER_JUMP } from '../shared/tiger-jump';
import { TIGER_MOVER } from '../shared/tiger-mover';
import { TIGER_WALK } from '../shared/tiger-walk';
import { groupOf, type SkeletonDefinition } from '../shared/skeleton-definition';
import { computeBackMotion, computeCurve, computeRunMotion, computeTail } from './back';
import { createBodyPath, createGirdle, type Girdle } from './body-path';
import { createFootwork, type FootDefinition } from './footwork';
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
/** rounds in which the neck closes in on holding the head still */
const AIM_PASSES = 3;
/** rounds in which the neck bends out of something in the way, and degrees each */
const AVOID_PASSES = 10;
const AVOID = 7;
/** most a tail joint swings out of an obstacle per pose, radians */
const TAIL_STEP = 0.06;
/** how far off a surface the tail keeps, meters */
const TAIL_MARGIN = 0.08;
/** most an upper bone of a leg swings per pose, radians: a folded leg would whip around */
const BONE_SWING = 0.4;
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
/** seconds to absorb a landing */
const ABSORB_TIME = 0.25;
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
}

export interface LocomotionOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: SkeletonDefinition;
  segments: readonly Segment[];
  position?: Vector3;
}

export function createLocomotion({ rapier, world, definition, segments, position: start = new Vector3() }: LocomotionOptions) {
  // the rest pose on level ground, root above the origin: all offsets are taken from it
  const pitch = levelPitch(segments);
  const restPose = computePose(segments, {}, new Vector3(0, definition.rootHeight, 0), new Quaternion().setFromAxisAngle(LATERAL, pitch));
  const lift = measureGroundOffset(segments, restPose, () => 0);
  const rootHeight = definition.rootHeight + lift;
  /** of the body path over the surface */
  const height = rootHeight * TIGER_MOVER.stance;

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
      mount: new Vector3(mount.x, mount.y - TIGER_MOVER.squat - height, mount.z - girdleZ),
      length: [chain.upper, chain.lower, chain.meta].reduce((sum, bone) => sum + segments[bone]!.definition.length, 0),
    };
  });
  /** shoulders and hips from their girdles, the middle of both sides */
  const [shoulders, hips] = [feet[0]!.mount, feet[2]!.mount].map((mount) => mount.clone().setX(0)) as [Vector3, Vector3];

  const surface = createSurface(rapier, world);
  const path = createBodyPath({ surface, height, length: frontZ - hindZ, rounding: TIGER_MOVER.rounding, stepOver: TIGER_MOVER.stepOver });
  const footwork = createFootwork(surface, feet, height);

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
  const girdles = (): readonly [Girdle, Girdle] => (isAirborne ? [flying.front, flying.rear] : [path.front, path.rear]);

  const read = () => {
    const [front, rear] = girdles();
    center.addVectors(front.point, rear.point).multiplyScalar(0.5);
    forward.subVectors(front.point, rear.point).normalize();
    up.addVectors(front.up, rear.up);
    up.addScaledVector(forward, -up.dot(forward));
    if (up.lengthSq() < 1e-6) up.copy(rear.up);
    up.normalize();
    frame.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, forward), up, forward));
    position.copy(center).addScaledVector(up, -TIGER_MOVER.squat);
    // straight up a wall there is no compass direction: the last one stands
    if (Math.hypot(forward.x, forward.z) > 0.3) heading = Math.atan2(forward.x, forward.z);
  };
  read();

  /** body space of a held direction: turns with every surface taken */
  const control = new Quaternion();
  const carried = new Quaternion();
  let movingSpeed = 0;
  let runSpeed: number = TIGER_RUN.speed;
  let cycle = 0;
  let pending = 0;
  /** 0 walk, 1 trot, 2 gallop, and between; changes no faster than the paws can follow */
  let blend = 0;
  let curving = 0;
  let unsupported = 0;
  let isCharging = false;
  let power = 0;
  let absorb = 0;
  let isSprinting = false;
  const velocity = new Vector3();
  let flight: { path: JumpPath | null; time: number; up: Vector3; forward: Vector3 } = {
    path: null, time: 0, up: new Vector3(0, 1, 0), forward: new Vector3(0, 0, 1),
  };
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
    flight = { path: jump, time: 0, up: landingUp.clone(), forward: travel.clone() };
    isAirborne = true;
    setFlying();
  };

  /** holds a surface again, its normal `normal`, facing along `travel` */
  const land = (point: Vector3, normal: Vector3, travel: Vector3): void => {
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
    absorb = ABSORB_TIME;
    footwork.place(path.front, path.rear);
  };

  const fly = (dt: number): void => {
    flight.time += dt;
    const jump = flight.path;
    if (jump) {
      const share = Math.min(1, flight.time / jump.duration);
      jumpPathPoint(jump, share * jump.duration, air.center);
    } else {
      velocity.y -= GRAVITY * dt;
      air.center.addScaledVector(velocity, dt);
    }
    const turn = 1 - Math.exp(-RIGHTING * dt);
    air.up.lerp(flight.up, turn).normalize();
    air.forward.lerp(flight.forward, turn).addScaledVector(air.up, -air.forward.dot(air.up)).normalize();
    setFlying();
    footwork.tuck(flying.front, flying.rear, turn * 2);
    if (jump) {
      if (flight.time >= jump.duration) {
        const at = jumpPathPoint(jump, jump.duration, new Vector3());
        land(at, flight.up, flight.forward);
      }
      return;
    }
    const below = surface.groundBelow(air.center, height);
    if (velocity.y <= 0 && below !== null && air.center.y - below <= height) {
      land(air.center.clone().setY(below + height), UP, velocity.clone());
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
      const most = TIGER_MOVER.turnRate * RADIANS * dt;
      turned = MathUtils.clamp(difference, -most, most);
      path.turn(turned);
    }
    curving += (Math.min(1, Math.abs(turned) / (TIGER_MOVER.turnRate * RADIANS * dt)) - curving) * Math.min(1, 6 * dt);
    // the shoulders set the pace: once they are over a ledge it walks on
    const isSteep = path.front.up.y < FLOOR;
    const flat = isSprinting ? runSpeed : TIGER_WALK.speed;
    const isPulling = isSprinting || footwork.isHooked(path.front);
    const fastest = isSteep ? (isPulling ? TIGER_MOVER.climbSprintSpeed : TIGER_MOVER.climbSpeed) : flat;
    const goal = isCharging && !strength ? 0 : strength * fastest;
    const most = (isSprinting ? TIGER_RUN.acceleration : TIGER_WALK.acceleration * 2) * dt;
    movingSpeed += MathUtils.clamp(goal - movingSpeed, -most, most);
    if (isSteep) movingSpeed = Math.min(movingSpeed, fastest);
    if (!footwork.isHeld(path.front, path.rear, path.front.forward)) path.move(movingSpeed * dt);
    // the held direction goes along with the surface; on the floor it is the world's again
    control.premultiply(carried.clone().invert().premultiply(path.tilt));
    carried.copy(path.tilt);
    if (path.front.up.y > LEVEL) control.slerp(new Quaternion(), 1 - Math.exp(-6 * dt));

    const phases = NAMES.map((name) => mix((i) => TIGER_GAITS[i]!.phases[name]));
    const gait = {
      ...TIGER_WALK.gait,
      swingFraction: mix((i) => TIGER_GAITS[i]!.swingFraction),
      stepHeight: mix((i) => TIGER_GAITS[i]!.stepHeight),
      maxStride: TIGER_MOVER.maxStride,
    };
    const isMoving = movingSpeed > 0.02 || Math.abs(turned) > 1e-3;
    const cadence = cadenceFor(gait, movingSpeed);
    if (isMoving || footwork.feet.some((foot) => foot.isSwinging)) cycle += cadence * dt;
    footwork.update(dt, path.front, path.rear, {
      cycle, phases, gait, cadence, speed: movingSpeed, isMoving, isSprinting, curving,
    });

    unsupported = path.isSupported() ? 0 : unsupported + dt;
    if (unsupported > TIGER_MOVER.fallAfter) {
      velocity.copy(forward).multiplyScalar(movingSpeed * 0.3);
      takeOff(null, UP, forward.clone().setY(0).lengthSq() > 0.01 ? forward.clone().setY(0).normalize() : up.clone().negate().setY(0).normalize());
    }
  };

  const step = (dt: number, input: MoveInput): void => {
    const wantedGait = ramp(movingSpeed, TIGER_RUN.toTrot) + ramp(movingSpeed, TIGER_RUN.toGallop);
    blend += MathUtils.clamp(wantedGait - blend, -TIGER_RUN.shift * dt, TIGER_RUN.shift * dt);
    absorb = Math.max(0, absorb - dt);
    if (isCharging) power = Math.min(1, power + dt / TIGER_JUMP.chargeTime);
    if (isAirborne) fly(dt);
    else walk(dt, input);
    read();
    const [front, rear] = girdles();
    for (const [end, girdle] of [['front', front], ['rear', rear]] as const) {
      const wanted = Math.atan2(-girdle.forward.dot(up), girdle.forward.dot(forward));
      pitched[end] += MathUtils.clamp(wanted - pitched[end], -SPINE_SPEED * dt, SPINE_SPEED * dt);
    }
  };

  const update = (dt: number, input: MoveInput) => {
    isSprinting = input.isSprinting ?? false;
    if (dt <= 0) return;
    pending += Math.min(dt, MAX_FRAME);
    while (pending >= TICK - 1e-9) {
      step(TICK, input);
      pending -= TICK;
    }
    const share = 1 - Math.exp(-TIGER_BACK.ease * dt);
    const before = speed;
    speed += (center.distanceTo(lastCenter) / dt - speed) * Math.min(1, share * 3);
    const turned = Math.atan2(new Vector3().crossVectors(lastForward, forward).dot(up), lastForward.dot(forward));
    turning += (turned / RADIANS / dt - turning) * share;
    lastCenter.copy(center);
    lastForward.copy(forward);
    isStanding = speed < 0.05 && !paws.some((paw) => paw.isSwinging);
    stir += ((isStanding ? 0 : 1) - stir) * share;
    const { most, ease, swing, brake } = TIGER_BACK.counter;
    const eased = 1 - Math.exp(-ease * dt);
    const clamp = (value: number) => Math.min(most, Math.max(-most, value));
    const pull = turning * RADIANS * Math.max(0, speed - TIGER_WALK.speed);
    tail = {
      swing: tail.swing + (clamp(pull * swing) - tail.swing) * eased,
      lift: tail.lift + (clamp(((before - speed) / dt) * brake) - tail.lift) * eased,
    };
  };

  const jumpTo = (point: Vector3, normal: Vector3, share: number): JumpPath | null => {
    if (isAirborne) return null;
    const target = point.clone().addScaledVector(normal, height);
    const most = (isSprinting ? TIGER_MOVER.sprintJumpSpeed : TIGER_MOVER.jumpSpeed) * MathUtils.lerp(MIN_POWER, 1, share);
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
    const most = (isSprinting ? TIGER_MOVER.sprintJumpSpeed : TIGER_MOVER.jumpSpeed) * MathUtils.lerp(MIN_POWER, 1, share);
    const toward = target ? target.point.clone().sub(center) : forward.clone();
    toward.addScaledVector(up, -toward.dot(up)).normalize();
    velocity.copy(toward).multiplyScalar(movingSpeed).add(toward.clone().add(up).setLength(most * 0.75));
    takeOff(null, UP, toward.clone().setY(0).normalize());
  };

  /** bones past the toe joint, posed on top of the laid legs */
  const digits = new Set(segments.flatMap((s, i) => (/(Tips|[tT]humb(Tip)?)$/.test(s.definition.name) ? [i] : [])));
  const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));

  const neck = segments.filter((s) => s.definition.part === 'neck').map((s) => s.definition);
  const skull = segments.findIndex((s) => s.id === 'skull');
  /** turns neck and skull against the trunk, so the head stays where and how it would be with a still back */
  const steadyHead = (moved: Record<string, NonNullable<JointAngles[string]>>, still: JointAngles, stillTurn: Quaternion, root: Vector3, turn: Quaternion) => {
    const wanted = computePose(segments, still, position, stillTurn)[skull]!;
    const reach = neck.reduce((sum, { length, direction }) => sum + length * Math.cos(direction * RADIANS), 0);
    for (let pass = 0; pass < AIM_PASSES; pass++) {
      const got = computePose(segments, moved, root, turn)[skull]!;
      const off = got.start.clone().sub(wanted.start);
      const left = off.dot(LATERAL.clone().applyQuaternion(frame));
      const above = off.dot(up);
      // every segment of the neck takes its share
      for (const { name } of neck) {
        moved[name] = add(moved[name], {
          bend: Math.atan(above / reach) / RADIANS / neck.length,
          side: Math.atan(left / reach) / RADIANS / neck.length,
        });
      }
    }
    // and the skull keeps looking the same way
    const got = computePose(segments, moved, root, turn)[skull]!;
    const error = got.orientation.clone().invert().multiply(wanted.orientation);
    const euler = new Euler().setFromQuaternion(error, 'XZY');
    moved.skull = add(moved.skull, { bend: euler.x / RADIANS, twist: euler.y / RADIANS, side: euler.z / RADIANS });
  };

  /** bends the neck until neither it nor the head is inside anything */
  const headParts = segments.flatMap((s, i) => (s.definition.part === 'head' || s.definition.part === 'neck' ? [i] : []));
  const probe = new Vector3();
  const off = new Vector3();
  /** how deep the worst of head and neck is in something, the way out into `way` */
  const sunk = (poses: readonly SegmentPose[], way: Vector3): number => {
    let worst = 0;
    for (const i of headParts) {
      const { thickness } = segments[i]!.definition;
      for (const [share, radius] of [[0.5, thickness[0]], [1, thickness[1]]] as const) {
        probe.lerpVectors(poses[i]!.start, poses[i]!.end, share);
        const hit = world.projectPoint(probe, false);
        if (!hit) continue;
        off.set(probe.x - hit.point.x, probe.y - hit.point.y, probe.z - hit.point.z);
        const distance = off.length();
        const depth = hit.isInside ? radius + distance : radius - distance;
        if (depth > worst && distance > 1e-6) {
          worst = depth;
          way.copy(off).multiplyScalar(hit.isInside ? -1 / distance : 1 / distance);
        }
      }
    }
    return worst;
  };
  const way = new Vector3();
  const headAt = new Vector3();
  const tailParts = segments.flatMap((s, i) => (s.definition.part === 'tail' ? [i] : []));
  const still = new Quaternion();
  /** where it is put down, the tail is out of everything at once */
  let isFirstPose = true;
  const tailTurns = tailParts.map(() => new Quaternion());
  /** turns the tail from joint `n` to its tip */
  const swingTail = (poses: SegmentPose[], n: number, turn: Quaternion): void => {
    const pivot = poses[tailParts[n]!]!.start.clone();
    for (const j of tailParts.slice(n)) {
      const own = poses[j]!;
      for (const point of [own.start, own.end]) point.sub(pivot).applyQuaternion(turn).add(pivot);
      own.orientation.premultiply(turn);
    }
  };
  /** swings the joints of the tail out of anything it hangs in, from the root down, easing in and out */
  const clearTail = (poses: SegmentPose[]): void => {
    for (const [n, i] of tailParts.entries()) {
      const pose = poses[i]!;
      // kept off a little further than it touches, so it gives way early and gently
      const radius = segments[i]!.definition.thickness[1] + TAIL_MARGIN;
      const turn = tailTurns[n]!;
      turn.rotateTowards(still, TAIL_STEP / 3);
      swingTail(poses, n, turn);
      const hit = world.projectPoint(pose.end, false);
      if (!hit) continue;
      off.set(pose.end.x - hit.point.x, pose.end.y - hit.point.y, pose.end.z - hit.point.z);
      const distance = off.length();
      if ((!hit.isInside && distance >= radius) || distance < 1e-6) continue;
      off.multiplyScalar((hit.isInside ? -(distance + radius) : radius - distance) / distance);
      const along = probe.subVectors(pose.end, pose.start).normalize();
      const aim = off.add(pose.end).sub(pose.start).normalize();
      const more = new Quaternion().rotateTowards(new Quaternion().setFromUnitVectors(along, aim), isFirstPose ? Math.PI : TAIL_STEP);
      turn.premultiply(more);
      swingTail(poses, n, more);
    }
    isFirstPose = false;
  };
  const avoid = (moved: Record<string, NonNullable<JointAngles[string]>>, root: Vector3, turn: Quaternion): void => {
    /** decided once, or it goes up and down in turns */
    let over = 0;
    for (let pass = 0; pass < AVOID_PASSES; pass++) {
      const poses = computePose(segments, moved, root, turn);
      if (sunk(poses, way) < 0.005) return;
      headAt.copy(poses[headParts.at(-1)!]!.start);
      const lateral = way.dot(side.crossVectors(up, forward));
      const above = way.dot(up);
      // what is straight ahead is passed above, unless it reaches up there as well: then below
      const isAhead = Math.abs(above) < 0.3 && Math.abs(lateral) < 0.5;
      if (isAhead && over === 0) over = surface.distanceTo(probe.copy(headAt).addScaledVector(up, 0.3)) > 0.15 ? 1 : -1;
      const rise = over || above;
      for (const { name } of neck) {
        moved[name] = add(moved[name], { bend: (-rise * AVOID) / neck.length, side: (-lateral * AVOID) / neck.length });
      }
      moved.skull = add(moved.skull, { bend: (-rise * AVOID) / 2, side: (-lateral * AVOID) / 2 });
    }
  };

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
  /** the direction of `bone` in the world, swung on from `held` by `BONE_SWING` at most */
  const damp = (held: Vector3, bone: Vector3): Vector3 => {
    const aim = bone.applyQuaternion(inverse.copy(frame).invert()).normalize();
    const angle = held.lengthSq() > 0 ? held.angleTo(aim) : 0;
    if (angle > BONE_SWING) held.applyQuaternion(easing.setFromUnitVectors(held, aim).slerp(new Quaternion(), 1 - BONE_SWING / angle));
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
    const motion = computeBackMotion(cycle, (walkShare * stir * backMotion) / (1 + Math.abs(turning) / TIGER_BACK.turnCalm));
    const curve = computeCurve(turning * backMotion);
    const run = computeRunMotion(cycle, blend);
    const [front, rear] = girdles();
    const limit = TIGER_MOVER.spineBend * RADIANS;
    const hipPitch = MathUtils.clamp(pitched.rear, -limit, limit);
    const bend = MathUtils.clamp(pitched.front - hipPitch, -2 * limit, 2 * limit) / RADIANS / 2;
    // rounded while it gathers itself
    const power01 = isCharging ? 1 - (1 - power) ** 2 : 0;
    const gathered = power01 * TIGER_JUMP.crouchBend;
    const swayed = frame.clone()
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, hipPitch))
      .multiply(orientation)
      .multiply(new Quaternion().setFromAxisAngle(UP, (motion.yaw + curve.yaw) * -RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, motion.roll * RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, (run.pitch * backMotion - gathered * HIP_SHARE) * RADIANS));
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(body)) moved[name] = { ...own };
    for (const [name, own] of Object.entries(motion.angles)) moved[name] = add(moved[name], own);
    for (const [name, own] of Object.entries(computeTail(tail.swing, tail.lift + power01 * TIGER_JUMP.tailLift))) moved[name] = add(moved[name], own);
    for (const [name, own] of Object.entries(run.angles)) moved[name] = add(moved[name], { bend: own.bend * backMotion });
    // the tail is the end of the spine: it carries the curve of the back on
    const flex = (run.angles.lowerBack.bend * backMotion + gathered) * TIGER_BACK.tail.follow;
    for (let i = 1; i <= TIGER_BACK.tail.followSegments; i++) moved[`tail${i}`] = add(moved[`tail${i}`], { bend: flex });
    // the head is held steady about where the curved spine puts it
    const still: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(body)) still[name] = { ...own };
    for (const [chain, own] of Object.entries(curve.angles)) {
      // the neck shares its bend among its segments
      const names = chain === 'neck' ? neck.map((s) => s.name) : [chain];
      for (const name of names) {
        const part = { side: own.side / names.length };
        still[name] = add(still[name], part);
        moved[name] = add(moved[name], part);
      }
    }
    // the back bends from the hips to the shoulders
    for (const name of ['lowerBack', 'chest']) {
      const part = { bend };
      still[name] = add(still[name], part);
      moved[name] = add(moved[name], part);
    }
    const curved = frame.clone().multiply(new Quaternion().setFromAxisAngle(LATERAL, hipPitch)).multiply(orientation).multiply(new Quaternion().setFromAxisAngle(UP, curve.yaw * -RADIANS));
    for (const [name, share] of [['lowerBack', 1], ['chest', 0.5]] as const) {
      moved[name] = add(moved[name], { bend: gathered * share });
    }
    // the hips sit on their girdle, the trunk points at the shoulders over theirs
    const jointAt = (girdle: Girdle, mount: Vector3) =>
      new Vector3(mount.x, mount.y, mount.z)
        .applyMatrix4(basis.makeBasis(side.crossVectors(girdle.up, girdle.forward), girdle.up, girdle.forward))
        .add(girdle.point);
    const hipGoal = jointAt(rear, hips);
    const shoulderGoal = jointAt(front, shoulders);
    const trial = computePose(segments, moved, new Vector3(), swayed);
    const middleOf = (pose: readonly SegmentPose[], i: number) => pose[chains[i]!.upper]!.start.clone().add(pose[chains[i + 1]!.upper]!.start).multiplyScalar(0.5);
    const hipNow = middleOf(trial, 2);
    const align = new Quaternion().setFromUnitVectors(middleOf(trial, 0).sub(hipNow).normalize(), shoulderGoal.sub(hipGoal).normalize());
    swayed.premultiply(align);
    curved.premultiply(align);
    // a dip as it gathers itself and lands, and the bounce of the gait
    const dip = height * TIGER_JUMP.crouchDepth * Math.max(power01, Math.sin(Math.PI * (absorb / ABSORB_TIME)) * 0.6);
    const root = hipGoal.clone().sub(hipNow.applyQuaternion(align)).addScaledVector(up, (motion.rise + run.rise * stir) - dip);
    steadyHead(moved, still, curved, root, swayed);
    avoid(moved, root, swayed);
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
      const pole = LATERAL.clone().applyQuaternion(frame).cross(ankle.clone().sub(hip)).multiplyScalar(paw.isFront ? 1 : -1);
      const [bent, reached] = bendLeg(hip, ankle, pole, first, second);
      const own = swung[NAMES.indexOf(paw.name)]!;
      const knee = damp(own.upper, bent.clone().sub(hip)).multiplyScalar(first).add(hip);
      const hock = damp(own.lower, reached.sub(bent)).multiplyScalar(second).add(knee);
      const foot = paw.point.clone().sub(hock).setLength(last).add(hock);
      posedSkeleton[upper] = lay(posedSkeleton[upper]!, hip, knee);
      posedSkeleton[lower] = lay(posedSkeleton[lower]!, knee, hock);
      posedSkeleton[meta] = lay(posedSkeleton[meta]!, hock, foot);
      // toes lie flat on the surface, pointing ahead; gripping, they curl into it
      const { isGripping, normal } = paw;
      const along = forward.clone();
      along.addScaledVector(normal, -along.dot(normal));
      if (along.lengthSq() < 1e-6) along.copy(up);
      along.normalize();
      if (isGripping) along.addScaledVector(normal, -TOE_CURL).normalize();
      const tip = along.multiplyScalar(segments[toes]!.definition.length).add(foot!);
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, foot!, tip);
    });
    // flat on the floor; the steeper the surface, the tighter they close
    const grip: Record<string, NonNullable<JointAngles[string]>> = {};
    paws.forEach((paw) => {
      const side = paw.name.endsWith('Left') ? 'Left' : 'Right';
      const steep = paw.isSwinging ? 0 : paw.isGripping ? 1 : MathUtils.clamp(1 - paw.normal.y, 0, 1);
      const { tips, thumb } = TIGER_WALK.grip;
      const own = paw.isFront
        ? { [`frontTips${side}`]: tips, [`thumb${side}`]: thumb, [`thumbTip${side}`]: thumb }
        : { [`hindTips${side}`]: tips, [`hindThumb${side}`]: thumb, [`hindThumbTip${side}`]: thumb };
      for (const [id, bend] of Object.entries(own)) {
        grip[id] = add(posed[id.replace(/(Left|Right)$/, '')], { bend: bend * steep });
      }
    });
    const result = computePose(segments, grip, root, swayed, posedSkeleton, digits);
    clearTail(result);
    return result;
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
    /** what the movement has of the tiger, for the debug view */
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
