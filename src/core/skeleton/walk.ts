/** Going over surfaces: turns and drives the body path at the pace the paws allow, and sets the footwork its gait. */
import { moveToward } from '../math';
import { MathUtils, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { createCharge } from '../charge';
import { cadenceFor, legPhase, mixPhase } from '../gait';
import { wrapAngle } from '../math';
import { planFootsteps } from '../footstep-plan';
import { onSurface, returnToWorld, turnToward } from '../control-frame';
import type { MoveInput } from '../move-input';
import type { BodyFrame } from './body-frame';
import type { createBodyPath } from './body-path';
import type { createFootwork } from './footwork';
import type { Rig } from './rig';
import type { Girdle } from './body-path';
import type { Surface } from '../surface';
import { createHeadroom, stepDuck } from '../duck';
import { mixGaits, type GaitState } from './gait-state';
import { FLOOR } from './locomotion-axes';
import { NAMES } from './rig';
import { RADIANS } from '../math';
import { createTwoLegs, SIDE_PACE } from './two-legs';
import { rearUp } from './rear-up';
import { armsFreed, isOnTwoLegs } from './reared';

/** how hard it brakes before a paw it has to wait for, meters per second squared */
/** furthest a paw lands ahead by its stance, share of its leg */
/** half the length of a paw */
const PAD = 0.04;
const NEAR = 0.3;
/** how fast it comes close to a face and rises from it, shares of its height per second */
const CARRY_RATE = 1.5;
/** how far ahead a face ends the planning, in heights of the shoulders */
const FACE_AHEAD = 3;
const LEAD = 0.25;
const BRAKE = 3;
/** ducked this far it goes under things */
const DOWN = 0.9;
/** slower than this it counts as stopped */
const STOPPED = 0.05;
/** facing the view, a way less ahead than this (cosine) is gone without turning there */
const AHEAD = 0.95;
/** facing the view, a way this far against the one it goes (cosine) is taken only once it stands */
const REVERSE = -0.3;
/** shares of the walking pace going aside and backward */
const SIDE_SPEED = 0.6;
const BACK_SPEED = 0.6;
/** standing, radians off the view at which it starts to turn, and at which it has */
const PIVOT = 0.5;
const PIVOTED = 0.05;
/**
 * Armed it keeps after the view all the time, aim coming before ease: the faster the further off it is, per second, up
 * to this many times its turn rate. No threshold, which would turn it by fits and starts.
 */
const ARMED = { follow: 8, rate: 2.5 };
/** how far past its braking distance the head looks for low things, and in what steps, meters */
const LOOK_MARGIN = 0.4;
const LOOK_STEP = 0.1;
/** in the order of the paws */
export const PAW_PHASES = NAMES.map((name) => legPhase(name.startsWith('front') ? 0 : 1, name.endsWith('Right'), 2));
interface WalkOptions {
  animal: AnimalMotion;
  path: ReturnType<typeof createBodyPath>;
  footwork: ReturnType<typeof createFootwork>;
  body: BodyFrame;
  surface: Surface;
  rig: Rig;
  state: GaitState;
  charge: ReturnType<typeof createCharge>;
  /** it lost its hold and drops, moving at `velocity` */
  drop: (velocity: Vector3, travel: Vector3) => void;
}

export function createWalk({ animal, path, footwork, body, surface, rig, state, charge, drop }: WalkOptions) {
  const headroom = createHeadroom(surface);
  const { low, high } = rig.headroom;
  const { duck } = animal;
  const twoLegs = createTwoLegs(animal, rig);
  const spots = [new Vector3(), new Vector3(), new Vector3()];
  /** the ground `ahead` of a girdle */
  const below = (spot: Vector3, { point, up, forward }: Girdle, ahead: number) =>
    spot.copy(point).addScaledVector(up, -rig.height).addScaledVector(forward, ahead);
  const isCovered = () =>
    headroom([below(spots[0]!, path.rear, 0), below(spots[1]!, path.front, 0), below(spots[2]!, path.front, rig.snout)], low, high);
  /** meters the head has left before something it would run into standing, up to where it would look */
  const clear = (range: number): number => {
    for (let far = 0; far <= range; far += LOOK_STEP) {
      if (headroom([below(spots[0]!, path.front, rig.snout + far)], low, high)) return far;
    }
    return Infinity;
  };
  const { forward, up } = body;
  const ramp = (value: number, [from, to]: readonly [number, number]) => MathUtils.smoothstep(value, from, to);
  const wanted = new Vector3();
  const fallVelocity = new Vector3();
  const toward = new Vector3();
  const heading = new Vector3();
  const under = new Vector3();
  const faceHit = new Vector3();
  const faceFrom = new Vector3();
  /** the planned foothold of each paw, by where it belongs under its girdle and how the body moves */
  const planFor = (phases: readonly number[], hindReach: number, 
    gait: { swingFraction: number }, cadence: number, turning: number, aim: Vector3, strength: number, goal: number, acceleration: number,
  ): ((i: number) => Vector3 | null) => {
    const { front, rear } = path;
    const heading = Math.atan2(front.forward.x, front.forward.z);
    const feet = footwork.feet.map(({ definition }, i) => {
      const girdle = definition.isFront ? front : rear;
      const behind = (girdle.point.x - front.point.x) * front.forward.x + (girdle.point.z - front.point.z) * front.forward.z;
      // as much further as the footwork sets a hind paw down
      const gathered = definition.isFront ? 0 : ((hindReach - 1) * state.movingSpeed * (1 - gait.swingFraction)) / cadence / 2;
      return { phase: phases[i]!, across: definition.rest.x * (1 + (animal.mover.isSprawled ? 0 : state.style.steps.width)), ahead: behind + definition.rest.z + gathered, heel: PAD, toe: PAD, most: definition.length * LEAD };
    });
    const ground = surface.groundBelow(front.point, rig.height) ?? front.point.y - rig.height;
    const steps = planFootsteps(surface, feet, {
      position: under.copy(front.point).setY(ground), heading, turning, turnLeft: strength > 0 ? wrapAngle(Math.atan2(aim.x, aim.z) - heading) : 0,
      speed: state.movingSpeed, goal, acceleration, cycle: state.cycle, cadence, swingFraction: gait.swingFraction,
      stance: (1 - gait.swingFraction) / cadence, shorten: 0,
    });
    return (i) => {
      const step = steps.find((each) => each.foot === i);
      // a step the leg could not take from here, up a face or off a ledge, is left to the search
      return step?.isSound && (!animal.mover.isClimbingByHolds || Math.abs(step.point.y - ground) <= animal.mover.stepOver) ? step.point : null;
    };
  };

  const jointAt = (out: Vector3, { point, up, forward }: Girdle, mount: Vector3) =>
    out.crossVectors(up, forward).multiplyScalar(mount.x).add(point).addScaledVector(up, mount.y).addScaledVector(forward, mount.z);
  const hips = new Vector3();
  const shoulders = new Vector3();
  const tall = new Vector3();
  /** how far reared up its hips are from where all fours have them: the legs step from where they are drawn */
  const rearedHips = (way: Vector3): Vector3 => {
    jointAt(hips, path.rear, rig.hips);
    jointAt(shoulders, path.front, rig.shoulders);
    tall.copy(hips);
    rearUp(hips, shoulders, path.rear.up, way, state.upright, animal.rearsTo, rig.rearLift - state.sink, rig.hipsAhead);
    return hips.sub(tall);
  };

  return (dt: number, input: MoveInput): void => {
    const isBiped = isOnTwoLegs(state.upright);
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    const { front } = path;
    onSurface(wanted, input, state.control, front.up);
    let turned = 0;
    const isFacingView = !!input.isFacingView && !!input.facing && front.up.y >= FLOOR;
    if (isFacingView) onSurface(toward, input.facing!, state.control, front.up).normalize();
    // facing the view it goes any way from there, unless it runs: then it turns where it goes
    const desired = heading.copy(wanted).normalize();
    const isAside = isFacingView && !state.isSprinting && path.rear.up.y >= FLOOR && desired.dot(toward) < AHEAD;
    const isMovingOn = state.movingSpeed >= STOPPED;
    // from one way to the opposite it comes to a stop first
    const isTurningRound = strength > 0 && isFacingView && !state.isSprinting && isMovingOn &&
      desired.dot(state.isSliding ? state.travel : front.forward) < REVERSE;
    if (strength > 0 && !isTurningRound) {
      if (!isAside) state.travel.copy(front.forward);
      else if (!state.isSliding || !isMovingOn) state.travel.copy(isMovingOn ? front.forward : desired);
      state.isSliding = isAside;
    } else if (!isFacingView) state.isSliding = false;
    if (state.isSliding && strength > 0 && !isTurningRound) {
      state.travel.applyAxisAngle(front.up, turnToward(state.travel, desired, front.up, animal.mover.turnRate, dt));
    }
    if (strength > 0 && wanted.lengthSq() > 1e-6 && !state.isSliding) {
      if (!isTurningRound) {
        turned = turnToward(front.forward, wanted, front.up, animal.mover.turnRate, dt);
        // on two legs there is no leading end: the body turns over its feet, and no hips trail behind
        if (isBiped && front.up.y >= FLOOR && path.rear.up.y >= FLOOR) path.pivot(turned, armsFreed(state.upright), rig.feet[2]!.rest.z);
        else path.turn(turned);
      }
      state.isPivoting = false;
    } else if (isFacingView && (state.isSliding || state.movingSpeed < STOPPED)) {
      // standing it turns after the view once that is well off, and then all the way; going aside it stays facing it
      const off = front.forward.angleTo(toward);
      state.isPivoting = off > (input.isArmed || (state.isSliding && state.movingSpeed > 0) ? 0 : state.isPivoting ? PIVOTED : PIVOT);
      if (state.isPivoting) {
        const most = animal.mover.turnRate * (input.isArmed ? ARMED.rate : state.isSliding ? 1 : 0.5);
        const rate = input.isArmed ? Math.min(most, (off * ARMED.follow) / RADIANS) : most;
        turned = turnToward(front.forward, toward, front.up, rate, dt);
        // it turns over the feet that carry it: on two legs those are under its hips
        path.pivot(turned, armsFreed(state.upright), rig.feet[2]!.rest.z);
      }
    }
    const tightness = Math.min(1, Math.abs(turned) / (animal.mover.turnRate * RADIANS * dt));
    state.curving += (tightness - state.curving) * Math.min(1, 6 * dt);
    // the shoulders set the pace: once they are over a ledge it walks on
    const isSteep = path.front.up.y < FLOOR;
    // before and on a face it comes close to it, as far as its legs need
    const isAtFace = isSteep || path.rear.up.y < FLOOR || path.isWallAhead(rig.height + animal.mover.rounding);
    state.carry = moveToward(state.carry, isAtFace ? animal.mover.climbStance ?? 1 : 1, CARRY_RATE * dt);
    path.setHeight(rig.height * state.carry);
    footwork.setHeight(rig.height * state.carry);
    stepDuck(state, duck.rate, dt, isCovered);
    path.setCeiling(state.duck > 0 ? low : Infinity);
    const isDown = state.duck > 0 && state.isDucking;
    const flat = isDown ? animal.walk.speed * duck.speed : state.isSprinting ? state.runSpeed : animal.walk.speed;
    const isPulling = (state.isSprinting && !state.isSliding) || footwork.isHooked(path.front);
    /** share of its pace left going aside or backward */
    const along = state.travel.dot(front.forward);
    const share = state.isSliding ? MathUtils.lerp(isBiped ? SIDE_PACE : SIDE_SPEED, along > 0 ? 1 : BACK_SPEED, Math.abs(along)) : 1;
    /** on two legs, how much of its way goes to the side */
    const across = isBiped && state.isSliding ? Math.sqrt(Math.max(0, 1 - along * along)) : 0;
    const pace = state.isSprinting ? twoLegs.run : twoLegs.speed;
    // a style quickens or slows the walk, not the climb
    const styled = state.style.steps;
    // a sprawled leg is out as far as it reaches: no style sets its feet wider
    const widening = animal.mover.isSprawled ? 0 : styled.width;
    const fastest = isSteep && !isBiped ? (isPulling ? animal.mover.climbSprintSpeed : animal.mover.climbSpeed) : (isBiped ? pace : flat) * share * (1 + styled.speed);
    state.striding = Math.min(1, state.movingSpeed / twoLegs.speed);
    // slower and slower toward where a paw would tear off, so it comes to wait there without a jolt
    let room = footwork.room(path.front, path.rear, path.front.forward);
    // too low to get under it standing: it comes to wait before it
    if (state.duck < DOWN && !isSteep) {
      room = Math.min(room, Math.max(0, clear(state.movingSpeed ** 2 / (2 * BRAKE) + LOOK_MARGIN) - LOOK_STEP));
    }
    const goal = Math.min((charge.isHeld && !strength) || isTurningRound ? 0 : strength * fastest, Math.sqrt(2 * BRAKE * room));
    const most = (state.isSprinting ? animal.run.acceleration : animal.walk.acceleration * 2) * dt;
    state.movingSpeed += MathUtils.clamp(goal - state.movingSpeed, -Math.max(most, BRAKE * dt), most);
    if (isSteep) state.movingSpeed = Math.min(state.movingSpeed, fastest);
    if (!state.isSliding) path.move(Math.min(state.movingSpeed * dt, room));
    else if (!path.slide(state.travel, state.movingSpeed * dt)) state.movingSpeed = 0;
    // the held direction goes along with the surface; on the floor it is the world's again
    state.control.premultiply(state.carried.clone().invert().premultiply(path.tilt));
    state.carried.copy(path.tilt);
    returnToWorld(state.control, path.front.up, dt);

    // the order the paws lift in goes over from one gait into the next
    // climbing, its paws keep the order and the reach of the climb
    const onFloor = !isSteep && path.rear.up.y >= FLOOR;
    const footfalls = onFloor ? animal.footfalls : undefined;
    const [trot, gallop] = footfalls ?? [PAW_PHASES, PAW_PHASES];
    const phases = PAW_PHASES.map((walk, i) => mixPhase(mixPhase(walk, trot[i]!, Math.min(1, state.blend)), gallop[i]!, Math.max(0, state.blend - 1)));
    // two legs take turns
    if (isBiped) phases[3] = (phases[2]! + 0.5) % 1;
    const gait = {
      ...animal.walk.gait,
      // galloping, the two paws of a pair are in the air together
      isOverlapping: !!footfalls && state.blend > 0.5,
      swingFraction: mixGaits(state.blend, (i) => animal.gaits[i]!.swingFraction),
      stepHeight: mixGaits(state.blend, (i) => animal.gaits[i]!.stepHeight),
      maxStride: mixGaits(state.blend, (i) => (onFloor ? animal.gaits[i]!.maxStride : undefined) ?? animal.mover.maxStride) * MathUtils.lerp(1, duck.stride, state.duck),
    };
    // on two legs, from walking into running by its speed
    state.running = isBiped ? twoLegs.running(state.movingSpeed) : 0;
    if (isBiped) Object.assign(gait, twoLegs.gait(state.running, MathUtils.lerp(1, duck.stride, state.duck)));
    // running it comes down nearer under itself and pushes off further behind
    const lead = isBiped ? twoLegs.lead(state.running) : LEAD;
    if (onFloor) Object.assign(gait, { maxStride: gait.maxStride * (1 + styled.length), stepHeight: gait.stepHeight + styled.height });
    if (isBiped) gait.maxStride = twoLegs.sideStride(gait.maxStride, across);
    footwork.setWidth(onFloor ? widening + twoLegs.sideWidth(across) : 0);
    footwork.setAbreast(isBiped);
    // the hind legs gather far under the belly and lift high, on floors only
    const hindReach = onFloor && !isBiped ? mixGaits(state.blend, (i) => animal.gaits[i]!.hind?.reach ?? 1) : 1;
    const hindStepHeight = MathUtils.lerp(
      mixGaits(state.blend, (i) => animal.gaits[i]!.hind?.stepHeight ?? animal.gaits[i]!.stepHeight),
      twoLegs.runLift, state.running,
    ) + (onFloor ? styled.height : 0);
    const isMoving = state.movingSpeed > 0.02 || Math.abs(turned) > 1e-3;
    const cadence = cadenceFor(gait, state.movingSpeed);
    if (isMoving || footwork.isAstray() || footwork.feet.some((foot) => foot.isSwinging)) state.cycle += cadence * dt;
    // on a floor and going ahead, the footsteps are planned and the paws carry them out
    // looked for above what a step gets over, so a stair is none
    faceFrom.copy(path.front.point).setY(path.front.point.y - rig.height + animal.mover.stepOver + 0.05);
    // before a face or a trunk the paws look for their holds themselves: it is about to climb
    const isBefore = surface.cast(faceFrom, under.copy(faceFrom).addScaledVector(path.front.forward, rig.height * FACE_AHEAD), faceHit);
    const isPlanning = !isBiped && animal.mover.planFrom !== undefined && !isSteep && !(animal.mover.isClimbingByHolds && isBefore) && path.rear.up.y >= FLOOR && !footwork.isHooked(path.front) && !state.isSliding && state.movingSpeed > animal.mover.planFrom;
    const planned = isPlanning ? planFor(phases, hindReach, gait, cadence, turned / dt, wanted, strength, goal, most / dt) : undefined;
    state.stride = MathUtils.euclideanModulo(state.cycle - phases[2]! - gait.swingFraction, 1);
    state.sink = isBiped ? twoLegs.sink(gait.maxStride, state.stride, state.striding, state.running, 1 - gait.swingFraction) : 0;
    state.reachOver = gait.maxStride;
    footwork.setHipShift(rearedHips(forward));
    footwork.update(dt, path.front, path.rear, {
      travel: state.isSliding ? state.travel : undefined,
      cycle: state.cycle, phases, gait, cadence, speed: state.movingSpeed, isMoving, isSprinting: state.isSprinting, isDriven: strength > 0,
      // a paw touches down half the way it will stand ahead, or it trails behind
      // but no further than its shortest leg comfortably reaches
      stance: Math.min((1 - gait.swingFraction) / cadence, (2 * lead * Math.min(...footwork.feet.map((foot) => foot.definition.length))) / Math.max(state.movingSpeed, 1e-3)),
      curving: state.curving * MathUtils.lerp(animal.mover.turnSpread.still, 1, ramp(state.movingSpeed, [0, animal.mover.turnSpread.fullSpeed])),
      planned,
      hindReach,
      hindStepHeight,
      kick: state.running,
      keepsBeat: isBiped,
      hold: isBiped ? 'front' : state.hold,
      near: animal.mover.isSprawled ? NEAR : undefined,
    });

    const flight = isBiped ? Math.max(0, gait.swingFraction - 0.5) / cadence : 0;
    twoLegs.fly(state, flight > 0 && footwork.feet.every((foot, i) => i < 2 || foot.isSwinging), flight, dt);

    state.unsupported = path.isSupported() ? 0 : state.unsupported + dt;
    if (state.unsupported > animal.mover.fallAfter) {
      fallVelocity.copy(forward).multiplyScalar(state.movingSpeed * 0.3);
      drop(fallVelocity, forward.clone().setY(0).lengthSq() > 0.01 ? forward.clone().setY(0).normalize() : up.clone().negate().setY(0).normalize());
    }
  };
}
