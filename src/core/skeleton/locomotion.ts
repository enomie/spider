/**
 * An animal moving through a world: the body path carries shoulders and hips over any surface, the footwork places the
 * paws; walking or flying moves it, and the skeleton is posed over both.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3 } from 'three';
import type { CreaturePerception } from '../creature';
import { createAbsorber } from '../absorber';
import { createSurface } from '../surface';
import { MAX_FRAME, TICK } from '../../shared/constants';
import type { GaitStyle } from '../../shared/skeleton/gait-style';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import { createBodyFrame } from './body-frame';
import { createCarried } from './carried';
import { createBodyMotion } from './body-motion';
import { createBodyPath } from './body-path';
import { createFlight } from './flight';
import { createFootwork } from './footwork';
import { createGaitState } from './gait-state';
import { FLOOR } from './locomotion-axes';
import { airLimits } from '../air-body';
import { toRagdollSegments } from './skeleton-ragdoll';
import { createRig, NAMES, type Paw } from './rig';
import { createSkeletonPose } from './skeleton-pose';
import { createStandUp } from './stand-up';
import { isOnTwoLegs } from './reared';
import { LEVEL_AGAIN, rearUp, slopeOf, STEEPEST_UPRIGHT } from './rear-up';
import { createWalk } from './walk';
import { moveToward, WORLD_UP } from '../math';
import type { MoveInput } from '../move-input';
import { gatherCoil } from '../jump';
import { createCharge } from '../charge';
import { createImpact } from '../impact';
import { createIdle, glanceAt } from './idle';
import type { JointAngles, Segment, SegmentPose } from '../../shared/skeleton/segment-types';

export type { MoveInput, Paw };

/** seconds the digits take to close around what they hold, and a paw to lie onto a new surface */
const GRASP_TIME = 0.15;
/** fastest shoulders and hips pitch against each other, radians per second */
const SPINE_SPEED = 3.5;

export interface LocomotionOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: SkeletonDefinition;
  /** how this animal moves */
  animal: AnimalMotion;
  segments: readonly Segment[];
  /**
   * The same bones in the pose the joint ranges count from, where `definition` is another stance of one body: the legs
   * are solved within the joints of the body as it is.
   */
  anatomy?: readonly Segment[];
  position?: Vector3;
  /** the way it faces, radians from forward toward left */
  heading?: number;
}

/** an animal on four paws */
export function createLocomotion({ rapier, world, definition, animal, segments, anatomy = segments, position: start = new Vector3(), heading: facing = 0 }: LocomotionOptions) {
  const rig = createRig(definition, animal, segments);
  const { height, chains, restAt, frontZ, hindZ, feet } = rig;

  const surface = createSurface(rapier, world);
  const path = createBodyPath({ surface, height, length: frontZ - hindZ, rounding: animal.mover.rounding, stepOver: animal.mover.stepOver });
  const footwork = createFootwork(surface, feet, height, animal.mover);

  const ground = surface.groundBelow(start, 2) ?? start.y;
  const toward = new Vector3(Math.sin(facing), 0, Math.cos(facing));
  path.reset(new Vector3(start.x, ground + height, start.z).addScaledVector(toward, (frontZ - hindZ) / 2), WORLD_UP, toward);
  footwork.place(path.front, path.rear);

  const paws: Paw[] = NAMES.map((name, i) => {
    const foot = footwork.feet[i]!;
    return {
      name,
      chain: chains[i]!,
      isFront: feet[i]!.isFront,
      rest: { x: feet[i]!.rest.x, z: restAt(chains[i]!.toes).z, height: feet[i]!.rest.height },
      point: foot.point,
      normal: foot.normal,
      get progress() {
        return foot.progress;
      },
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

  const body = createBodyFrame(path, animal);
  const { center, forward, up, frame, position, girdles } = body;
  const state = createGaitState(animal.run.speed);
  const charge = createCharge(animal.jump.chargeTime);
  /** how far it is gathered, 0..1: unwinds as it springs, not at once */
  let coil = 0;
  /** it is down on all fours for the slope */
  let isTooSteep = false;
  const absorber = createAbsorber();
  /** per paw, eased: how far its digits are closed, 0..1, and the surface it lies on */
  const grasps = NAMES.map((_, i) => ({ hold: 0, claws: 0, normal: footwork.feet[i]!.normal.clone() }));
  /** nose down of shoulders and hips against the line between them, radians, eased */
  const pitched = { front: 0, rear: 0 };

  /** a fall or a leap with no aim ended harder than it can take */
  const impact = createImpact(animal.mover.limpSpeed ?? Infinity);
  const idle = createIdle(animal.idle);
  const carried = createCarried(segments, surface);
  let lookAt: Vector3 | null = null;
  const flight = createFlight({ animal, rig, surface, path, footwork, body, state, charge, absorber, impact,
    limits: airLimits(toRagdollSegments(segments), segments.flatMap((s, i) => (s.definition.part === 'trunk' ? [i] : []))),
  });
  const walk = createWalk({ animal, path, footwork, body, surface, rig, state, charge, drop: flight.drop });
  const movement = createBodyMotion(animal, body, paws, () => isOnTwoLegs(state.upright));
  const hipsUp = new Vector3();
  const shouldersUp = new Vector3();
  const standUp = createStandUp({
    footwork, surface, height, state,
    trunk(front, rear, upright) {
      for (const [out, girdle, { mount }] of [[hipsUp, rear, feet[2]!], [shouldersUp, front, feet[0]!]] as const) {
        out.copy(girdle.point).addScaledVector(girdle.up, mount.y).addScaledVector(girdle.forward, mount.z);
      }
      rearUp(hipsUp, shouldersUp, rear.up, front.forward, upright, animal.rearsTo, rig.rearLift, rig.hipsAhead);
      return { hips: hipsUp, shoulders: shouldersUp };
    },
  });
  const skeleton = createSkeletonPose({
    world, animal, definition, segments, anatomy, rig, surface, body, state, movement, paws, grasps, pitched, absorber, idle, coil: () => coil,
  });

  const ramp = (value: number, [from, to]: readonly [number, number]) => MathUtils.smoothstep(value, from, to);

  const step = (dt: number, input: MoveInput): void => {
    // trot and gallop are gaits of four legs: reared up it walks and runs, its spine not working as in a gallop
    const wantedGait = isOnTwoLegs(state.upright) ? 0 : ramp(state.movingSpeed, animal.run.toTrot) + ramp(state.movingSpeed, animal.run.toGallop);
    state.blend = moveToward(state.blend, wantedGait, animal.run.shift * dt);
    absorber.step(dt);
    charge.step(dt);
    // ducked while it waits for its moment to push
    coil = gatherCoil(coil, charge, flight.isGathering, dt, animal.jump.reachTime);
    if (!flight.isGathering) state.rear = Math.max(0, state.rear - dt / animal.jump.reachTime);
    if (body.isAirborne) {
      state.duck = Math.max(0, state.duck - animal.duck.rate * dt);
      flight.fly(dt);
    } else {
      // with its forepaws off the ground it walks on its hind legs, rising and coming down on the way
      walk(dt, input);
      // having decided to go down it stays down until the slope is clearly behind it
      const slope = Math.max(slopeOf(path.front.up), slopeOf(path.rear.up));
      isTooSteep = slope > (isTooSteep ? LEVEL_AGAIN : STEEPEST_UPRIGHT);
      standUp.step(dt, path.front, path.rear, !isTooSteep);
      flight.finishTurn(dt);
      flight.pushOff(dt);
    }
    body.read();
    for (const [i, { isSwinging, isGripping, normal }] of footwork.feet.entries()) {
      const grasp = grasps[i]!;
      const most = dt / GRASP_TIME;
      const hold = isSwinging ? 0 : isGripping ? 1 : MathUtils.clamp(1 - normal.y, 0, 1);
      grasp.hold = moveToward(grasp.hold, hold, most);
      grasp.claws = moveToward(grasp.claws, isGripping ? 1 : 0, most);
      grasp.normal.lerp(normal, Math.min(1, most)).normalize();
    }
    const [front, rear] = girdles();
    for (const [end, girdle] of [['front', front], ['rear', rear]] as const) {
      const wanted = Math.atan2(-girdle.forward.dot(up), girdle.forward.dot(forward));
      pitched[end] = moveToward(pitched[end], wanted, SPINE_SPEED * dt);
    }
  };

  const update = (dt: number, input: MoveInput) => {
    state.isSprinting = input.isSprinting ?? false;
    if (dt <= 0) return;
    skeleton.advance(Math.min(dt, MAX_FRAME));
    carried.advance(Math.min(dt, MAX_FRAME));
    // all of the frame, in equal steps: kept back, the rest would make frames move unevenly
    const frame = Math.min(dt, MAX_FRAME);
    const count = Math.ceil(frame / TICK - 1e-6);
    for (let i = 0; i < count; i++) step(frame / count, input);
    movement.measure(dt);
    const isStill = movement.isStanding && state.movingSpeed < 0.05 && coil === 0 && !body.isAirborne;
    idle.step(frame, isStill, glanceAt(lookAt, center, body.heading, animal.idle.look));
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
      return body.heading;
    },
    get isStanding() {
      return movement.isStanding;
    },
    pose: (posed?: JointAngles) => carried.pose(skeleton.pose(posed)),
    /** whether it has hit something hard enough to go limp since last asked */
    takeImpact: (): boolean => impact.take(),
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
    setBackMotion: skeleton.setBackMotion,
    hold: skeleton.hold,
    carry: skeleton.carry,
    draw: skeleton.draw,
    get held() {
      return skeleton.held;
    },
    /** 0 walk, 1 trot, 2 gallop, and between */
    get gait() {
      return state.blend;
    },
    get speed() {
      return movement.speed;
    },
    /** meters per second when sprinting */
    setRunSpeed(value: number): void {
      state.runSpeed = value;
    },
    get isAirborne() {
      return body.isAirborne;
    },
    get isClimbing() {
      return !body.isAirborne && up.y < FLOOR;
    },
    /** rears up on its hind legs while it stands, or comes down */
    setUpright(isAllowed: boolean): void {
      standUp.isWanted = isAllowed;
    },
    toggleUpright(): boolean {
      if (body.isAirborne || up.y < FLOOR) return false;
      standUp.isWanted = !standUp.isWanted;
      return true;
    },
    /** it takes over from one that stands: reared up from the start */
    startUpright(elevation: number): void {
      standUp.startUp(path.front, path.rear, elevation);
    },
    /** how far it is reared up, 0..1 */
    get upright() {
      return state.upright;
    },
    /** ducks, or stands up again */
    setGaitStyle(style: GaitStyle): void {
      state.style = style;
    },
    toggleDuck(): void {
      state.isDucking = !state.isDucking;
    },
    /** heights over the ground between which it gets under things only ducked */
    headroom: rig.headroom,
    /** holds the jump key: builds up power */
    charge(): void {
      // to jump it stands up
      state.isDucking = false;
      if (!body.isAirborne) charge.start();
    },
    cancelCharge(): void {
      charge.cancel();
    },
    canJump(point: Vector3, normal: Vector3): boolean {
      return flight.jumpTo(point, normal, charge.isHeld ? charge.power : 1) !== null;
    },
    /** leaves a wall or ceiling and drops */
    letGo: flight.letGo,
    /** lets go of the jump key: jumps onto the target, or as far toward it as it can */
    release(point?: Vector3 | null, normal?: Vector3): void {
      flight.release(point && normal ? { point, normal } : null);
    },
    update,
    look(point: Vector3 | null): void {
      lookAt = point;
    },
    /** goes on from the pose a body got up to: the paws it was built with are where they go */
    takeOver(stood: readonly SegmentPose[]): void {
      carried.takeOver(stood);
      body.read();
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      path.shift(x, z);
      footwork.shift(x, z);
      movement.shift(x, z);
      flight.shift(x, z);
      carried.shift(x, z);
      body.read();
    },
  };
}
