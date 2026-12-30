/**
 * One that walks upright on two legs: the hips follow the ground, the footwork places the feet, and this poses the
 * skeleton over both, the feet rolling from heel to toe and the arms swinging against the legs.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createSurface } from '../surface';
import { planFootsteps, type Footstep } from '../footstep-plan';
import { BIPED_PHASES } from '../gait';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { GaitStyle } from '../../shared/skeleton/gait-style';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import { createGirdle } from './body-path';
import { createFootwork } from './footwork';
import { createCarried } from './carried';
import { createArms } from './upright-arms';
import { readBones } from './upright-bones';
import { createClimb } from './upright-climb';
import { createRockedFeet, HEEL } from './upright-feet';
import { createIdle, glanceAt } from './idle';
import { createLeap } from './upright-leap';
import { createMantle } from './upright-mantle';
import { createOffFeet } from './upright-off-feet';
import { createPose } from './upright-pose';
import { createState } from './upright-state';
import { createWalk } from './upright-walk';
import type { MoveInput } from '../move-input';
import type { JointAngles, Segment, SegmentPose } from './skeleton';
import { MAX_FRAME, TICK } from '../../shared/constants';

export interface UprightOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: SkeletonDefinition;
  segments: readonly Segment[];
  position?: Vector3;
  /** the way it faces, radians from forward toward left */
  heading?: number;
}

export function createUpright({ rapier, world, definition, segments, position: start = new Vector3(), heading: facingWay = 0 }: UprightOptions) {
  const motion = HUMANOID_MOTION;
  const bones = readBones(definition, segments);
  const { height } = bones;
  const restWidths = bones.feet.map((foot) => foot.rest.x);

  const surface = createSurface(rapier, world);
  const footwork = createFootwork(surface, bones.feet, height, motion.footwork);
  /** the hips: both girdles of the footwork */
  const girdle = createGirdle();
  const ground = surface.groundBelow(start, 2) ?? start.y;
  girdle.point.set(start.x, ground + height, start.z);
  girdle.forward.set(Math.sin(facingWay), 0, Math.cos(facingWay));
  footwork.place(girdle, girdle);

  const carried = createCarried(segments, surface);
  const state = createState(girdle, height, facingWay);
  const { position, center, forward, read } = state;
  /** of its speed, what goes the way it faces: that carries a jump on */
  const onward = (): number => state.speed * Math.max(0, state.way.dot(state.forward));
  const leap = createLeap({ surface, footwork, girdle, height });
  const idle = createIdle(HUMANOID_MOTION.idle);
  let lookAt: Vector3 | null = null;
  const mantle = createMantle({ surface, footwork, girdle, height });
  const climb = createClimb({ surface, footwork, girdle, height });
  const arms = createArms({ surface, segments, bones, girdle, mantle, climb });
  const footOf = createRockedFeet(footwork, state, bones.arch);
  const walk = createWalk({ surface, footwork, girdle, bones, state, leap, footOf });
  const { fly, scale, pullUp } = createOffFeet({ footwork, girdle, state, idle, leap, mantle, climb });
  const pose = createPose({ surface, segments, bones, girdle, state, arms, footOf, idle, leap, mantle, climb });

  const step = (dt: number, input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    arms.easeGrip(dt);
    if (mantle.ledge) {
      pullUp(dt);
      return;
    }
    if (climb.isClimbing) {
      scale(dt, input);
      return;
    }
    // a leap that reaches a high face takes hold of it
    if (leap.isFlyingAt(forward) && climb.canStart(position, forward)) {
      leap.stop();
      climb.start(forward);
      return;
    }
    leap.step(dt, forward, onward(), input.isSprinting ?? false);
    idle.step(dt, strength === 0 && state.speed < 0.05 && leap.coil === 0 && !leap.isAirborne && !footwork.feet.some((foot) => foot.isSwinging),
      glanceAt(lookAt, center, state.heading, HUMANOID_MOTION.idle.look));
    if (leap.isAirborne) {
      fly(dt);
      return;
    }
    walk(dt, input);
  };

  return {
    /** the ground under the hips */
    position: position as Readonly<Vector3>,
    center: center as Readonly<Vector3>,
    feet: footwork.feet,
    /** the footholds ahead, planned when asked for; none standing or off the ground */
    get footsteps(): Footstep[] {
      if (state.speed < 0.05 || leap.isAirborne || mantle.ledge || climb.isClimbing) return [];
      const feet = bones.feet.map((foot, i) => ({ phase: BIPED_PHASES[i]!, across: foot.rest.x, ahead: foot.rest.z, heel: HEEL, toe: motion.footwork.toeReach! }));
      return planFootsteps(surface, feet, {
        position, heading: state.heading, turning: state.turning, speed: state.speed,
        cycle: state.cycle, cadence: state.cadence, swingFraction: state.swingFraction,
      });
    },
    get heading() {
      return state.heading;
    },
    get speed() {
      return state.speed;
    },
    /** off the ground: jumping, falling or on a ledge */
    get isAirborne() {
      return leap.isAirborne || mantle.ledge !== null || climb.isClimbing;
    },
    get isClimbing() {
      return mantle.ledge !== null || climb.isClimbing;
    },
    /** holds the jump key: gathers itself */
    /** ducks, or stands up again */
    toggleDuck(): void {
      state.isDucking = !state.isDucking;
    },
    charge(): void {
      // to jump it stands up
      state.isDucking = false;
      if (!mantle.ledge && !climb.isClimbing) leap.charge();
    },
    cancelCharge(): void {
      leap.cancel();
    },
    canJump(point: Vector3, normal: Vector3): boolean {
      return leap.canJump(point, normal, onward());
    },
    /** leaves a wall and drops */
    letGo(): void {
      if (!climb.isClimbing) return;
      climb.stop();
      leap.fall(forward.clone().negate(), 0.8);
    },
    /** lets go of the jump key: jumps onto the target, or as far ahead as it can */
    release(point?: Vector3 | null, normal?: Vector3): void {
      // on a wall it lets go
      if (climb.isClimbing) {
        this.letGo();
        return;
      }
      // before a ledge it pulls itself up instead
      const ledge = leap.isAirborne || mantle.ledge ? null : mantle.find(position, forward);
      if (ledge) {
        leap.cancel();
        mantle.start(ledge);
        return;
      }
      // and before a higher face it takes hold of it
      if (!leap.isAirborne && !mantle.ledge && climb.canStart(position, forward)) {
        leap.cancel();
        climb.start(forward);
        return;
      }
      leap.release(point && normal ? { point, normal } : null);
    },
    pose: (posed?: JointAngles) => carried.pose(pose(posed)),
    takeImpact: () => leap.takeImpact(),
    /** meters per second with Shift */
    setRunSpeed(value: number): void {
      state.runSpeed = value;
    },
    setBackMotion(amount: number): void {
      state.bodyMotion = amount;
    },
    /** how it walks: the waves of its trunk and arms */
    setGaitStyle(style: GaitStyle): void {
      state.style = style;
      // where the feet belong: the footwork takes them there by their steps
      bones.feet.forEach((foot, i) => (foot.rest.x = restWidths[i]! + foot.side * style.steps.width));
    },
    /** something to look at while it stands; null for none, to look around */
    look(point: Vector3 | null): void {
      lookAt = point;
    },
    update(dt: number, input: MoveInput): void {
      if (dt <= 0) return;
      const frame = Math.min(dt, MAX_FRAME);
      state.elapsed += frame;
      carried.advance(frame);
      const count = Math.ceil(frame / TICK - 1e-6);
      for (let i = 0; i < count; i++) step(frame / count, input);
    },
    /** goes on from the pose a body got up to: the paws it was built with are where they go */
    takeOver(stood: readonly SegmentPose[]): void {
      carried.takeOver(stood);
      read();
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      girdle.point.x -= x;
      girdle.point.z -= z;
      footwork.shift(x, z);
      leap.shift(x, z);
      mantle.shift(x, z);
      climb.shift(x, z);
      carried.shift(x, z);
      read();
    },
  };
}
