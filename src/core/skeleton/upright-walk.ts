/** One tick on its feet: it turns, speeds up or stops, the footwork steps, and the pelvis follows. */
import { stepDuck } from '../duck';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { BIPED_PHASES, cadenceFor } from '../gait';
import { planFootsteps } from '../footstep-plan';
import { HEEL } from './upright-feet';
import type { GaitDefinition } from '../../shared/creature-definition';
import type { GaitChannelName } from '../../shared/skeleton/gait-style';
import type { Surface } from '../surface';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import { wrapAngle, RADIANS, WORLD_UP } from '../math';
import type { MoveInput } from '../move-input';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import { createStridePhase, orientPelvis, sampleChannel } from './gait-channels';
import { createAhead } from './upright-ahead';
import type { UprightBones } from './upright-bones';
import type { createRockedFeet } from './upright-feet';
import type { createLeap } from './upright-leap';
import type { UprightState } from './upright-state';
import { DROP, EASE } from './upright-shared';

/** standing, a foot this far from its place is brought there, meters: two feet out of line by twice that show */
const SETTLED = 0.025;
/** fastest the pelvis moves up or down, meters per second */
const FASTEST_RISE = 1.2;

/** how much lower than the ground under it a foot has to be for the hips to sink to it, meters, and the share of its length the leg then takes */
const LOWER = 0.1;
const SINK_REACH = 0.93;
/** meters per second from which its steps follow the plan; slower it steps as it needs to */
const PLAN_FROM = 0.3;
/** share of its length a leg is stretched at most: it keeps a little bend */
const KNEE_SOFT = 0.97;
/** most the hips go down ahead of a landing, meters */
const ROOM_SINK = 0.08;
/** by how much of its lead a walked step up or down is shortened at most */
/** of its speed one loses at most on steps; a step this much higher or lower than a slope asks for all of it, meters */
/** on steps: the share by which its steps are slower, and by which a leg swings longer in each */
const STAIR_PACE = 0.2;
const STAIR_SWING = 0.07;
const STAIR_SLOW = 0.3;
const STAIR_SLOW_RUN = 0.45;
const SLOPE_RISE = 0.1;
const STEP_RISE = 0.1;
const SHORTEN = 0.3;
/** how fast the turning the plan reckons with follows, per second */
const TURN_EASE = 8;
/** most the hips go under their height over the ground, meters */
const MOST_SINK = 0.3;
/** share of the leg's length a planned foothold lies ahead at most */
const AHEAD_MOST = 0.45;
export interface WalkOptions {
  surface: Surface;
  footwork: ReturnType<typeof createFootwork>;
  /** the hips */
  girdle: Girdle;
  bones: UprightBones;
  state: UprightState;
  leap: ReturnType<typeof createLeap>;
  footOf: ReturnType<typeof createRockedFeet>;
}

/** it runs only if the way it goes is this far ahead (cosine) */
const RUNNING_AHEAD = 0.7;

export function createWalk({ surface, footwork, girdle, bones, state, leap, footOf }: WalkOptions) {
  const motion = HUMANOID_MOTION;
  const { legs, lengthOf, height, radius } = bones;
  const { position, forward, read } = state;
  const { isBlocked, isCovered, measureSlope, measureSteepness } = createAhead(surface, state);
  const from = new Vector3();
  const hit = new Vector3();
  const stridePhase = createStridePhase();
  const pelvis = new Quaternion();
  const joint = new Vector3();
  const wanted = new Vector3();
  /** how fast the hips rise or sink, meters per second */
  let heave = 0;
  /** where walking left the hips: if something else has moved them since, they start from rest */
  let left = 0;
  /** the ground it walked on last tick */
  let under = 0;
  const change = new Vector3();

  /** 0..1, how tight it curves */
  let curving = 0;
  /** what the plan needs of each foot; the rest place changes with the gait style */
  const planned = bones.feet.map((foot, i) => ({
    phase: BIPED_PHASES[i]!,
    // wider apart in a curve, as the legs would cross
    get across() { return foot.rest.x + foot.side * motion.footwork.turnSpread.rear * curving; }, ahead: foot.rest.z, heel: HEEL, toe: motion.footwork.toeReach!, most: foot.length * AHEAD_MOST,
  }));

  /** how much the hips ride the line of the footholds, 0..1: on stairs */
  let ramp = 0;
  let onFlight = 0;
  /** the height at the hips of the line from the hindmost standing foot to the foremost one standing or coming */
  const lineHeight = (): number => {
    const along = (point: Vector3): number => (point.x - girdle.point.x) * state.way.x + (point.z - girdle.point.z) * state.way.z;
    let behind: Vector3 | null = null;
    let before: Vector3 | null = null;
    for (const foot of footwork.feet) {
      const at = foot.isSwinging ? foot.foothold : foot.point;
      if (!foot.isSwinging && (!behind || along(at) < along(behind))) behind = at;
      if (!before || along(at) > along(before)) before = at;
    }
    if (!before) return position.y;
    behind ??= before;
    const run = along(before) - along(behind);
    const share = run > 0.05 ? MathUtils.clamp(-along(behind) / run, 0, 1) : 0.5;
    // going down the standing knee lowers the body: the hips stay with the lower foot, as they do without the line
    return before.y > behind.y ? MathUtils.lerp(behind.y, before.y, share) - radius : NaN;
  };

  return (dt: number, input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    let turned = 0;
    const isFacingView = !!input.isFacingView && !!input.facing;
    const turnRate = isFacingView ? motion.viewTurnRate : motion.turnRate;
    const aim = isFacingView ? input.facing! : strength > 0 ? input : null;
    if (aim) {
      const difference = Math.atan2(aim.x, aim.z) - state.heading;
      const shortest = wrapAngle(difference);
      const most = turnRate * RADIANS * dt;
      turned = MathUtils.clamp(shortest, -most, most);
      state.heading += turned;
      // far off its way it turns first, then sets off; facing the view it goes any way at once
      state.facing = isFacingView ? 1 : Math.max(0, 2 * Math.cos(shortest) - 1);
    }
    forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    girdle.forward.copy(forward);
    state.steepness += (measureSteepness() - state.steepness) * Math.min(1, EASE * dt);
    state.slope += (measureSlope() - state.slope) * Math.min(1, EASE / 2 * dt);
    const climbing = Math.min(1, Math.abs(state.slope) / (motion.steepest * RADIANS));
    const { steps } = state.style;
    // a brisk style still walks: it stays short of breaking into a run
    const walkSpeed = Math.min(motion.run.from[0], motion.walk.speed * (1 + steps.speed));
    const { duck } = motion;
    stepDuck(state, duck.rate, dt, isCovered);
    const isDown = state.isDucking || (state.duck > 0 && isCovered());
    const fast = isDown ? walkSpeed * duck.speed : input.isSprinting ? state.runSpeed : walkSpeed;
    if (isFacingView && strength > 0) wanted.set(input.x, 0, input.z).normalize();
    else wanted.copy(isFacingView && state.speed > 0 ? state.way : forward);
    /** 1 the way it goes is ahead, 0 to the side, -1 behind */
    const ahead = isFacingView ? wanted.dot(forward) : 1;
    const least = ahead < 0 ? motion.back : motion.aside;
    const share = (of: 'speed' | 'stride') => MathUtils.lerp(motion.aside[of], ahead < 0 ? least[of] : 1, Math.abs(ahead));
    // it runs only ahead
    const top = ahead > RUNNING_AHEAD ? fast : Math.min(fast, walkSpeed) * share('speed');
    const blocked = isBlocked(wanted);
    // and on steps, which the plan sees coming, one walks slower still: the knee needs the time
    const step = Math.max(0, ...state.plan.slice(0, 2).map((each) => Math.abs(each.point.y - under)));
    // a flight goes one way tread after tread; strewn blocks go up and down
    const rises = state.plan.slice(0, 3).map((each, i, plan) => Math.sign(Math.round((each.point.y - (plan[i - 1]?.point.y ?? under)) / SLOPE_RISE)));
    const isOneWay = !(rises.includes(1) && rises.includes(-1));
    onFlight += ((isOneWay ? MathUtils.smoothstep(ramp, 0.5, 1) : 0) - onFlight) * Math.min(1, EASE * dt);
    const onSteps = MathUtils.clamp((step - SLOPE_RISE) / STEP_RISE, 0, 1)
      // steps have level treads; a slope as steep is no stair
      * (state.plan.slice(0, 2).every((each) => each.isLevel) ? 1 : 0);
    ramp += (onSteps - ramp) * Math.min(1, EASE * dt);
    const goal = blocked ? 0 : strength * state.facing * top * (1 - climbing / 2) * (1 - (input.isSprinting ? STAIR_SLOW_RUN : STAIR_SLOW) * ramp);
    const up = (state.running > 0 ? motion.run.acceleration : motion.walk.acceleration) * dt;
    const down = (blocked || state.running > 0 ? motion.run.brake : motion.walk.acceleration) * dt;
    if (!isFacingView) {
      state.speed += MathUtils.clamp(goal - state.speed, -down, up);
      state.way.copy(forward);
    } else {
      // from one way to another over standing still, not round a corner at full speed
      change.copy(wanted).multiplyScalar(goal).addScaledVector(state.way, -state.speed);
      change.clampLength(0, goal < state.speed ? down : up).addScaledVector(state.way, state.speed);
      state.speed = change.length();
      if (state.speed > 1e-4) state.way.copy(change).divideScalar(state.speed);
    }
    state.running = MathUtils.smoothstep(state.speed, ...motion.run.from);
    state.sprinting = MathUtils.clamp((state.speed - motion.run.from[1]) / (motion.run.speed - motion.run.from[1]), 0, 1);
    girdle.point.addScaledVector(state.way, state.speed * dt);
    read();
    // between the ground under the hips and that under the feet, so a step does not throw them up
    const below = surface.groundBelow(position, motion.stepOver * 2, DROP);
    // a ledge is where the ground itself drops away; hips that lag behind on stairs are none
    const floor = girdle.point.y === left ? Math.min(under, position.y) : position.y;
    under = below ?? under;
    if (below === null || below < floor - motion.stepOver) {
      leap.fall(state.way, state.speed);
      return;
    }
    {
      const stood = footwork.feet.reduce((sum, foot) => sum + (foot.point.y - radius) / 2, 0);
      let wanted = (below + stood) / 2 + height;
      // going down the hips sink until the leg gets to where a paw stands or is about to
      for (const { point, foothold, isSwinging, definition } of footwork.feet) {
        const at = isSwinging ? foothold : point;
        const share = MathUtils.smoothstep(below - (at.y - radius), 0, 2 * LOWER);
        if (share <= 0) continue;
        const flat = Math.hypot(at.x - girdle.point.x, at.z - girdle.point.z);
        const most = at.y - radius + Math.sqrt(Math.max(0, (definition.length * SINK_REACH) ** 2 - flat ** 2));
        wanted = Math.min(wanted, MathUtils.lerp(wanted, most, share));
      }
      // never far under what it stands on, however low a foot is to go
      wanted = Math.max(wanted, below + height - MOST_SINK);
      // on stairs the hips do not follow each tread: they ride one line from the foot they stand on to the next foothold
      const line = ramp > 0 ? lineHeight() : NaN;
      if (!Number.isNaN(line)) wanted = MathUtils.lerp(wanted, line + height, ramp);
      // critically damped: the hips have mass, their speed does not jump
      const stiff = EASE;
      if (girdle.point.y !== left) heave = 0;
      heave += (stiff * stiff * (wanted - girdle.point.y) / 4 - stiff * heave) * Math.min(dt, 1 / stiff);
      // running, the ground changes too fast to only follow: along a slope or stairs the hips go with the way gone
      girdle.point.y += heave * dt + Math.tan(state.slope) * state.speed * state.running * dt;
      left = girdle.point.y;
    }
    read();

    const mix = (of: (gait: GaitDefinition) => number) => MathUtils.lerp(of(motion.walk.gait), of(motion.run.gait), state.running);
    const gait: GaitDefinition = {
      ...motion.walk.gait,
      swingFraction: mix((g) => g.swingFraction) + STAIR_SWING * onFlight * (1 - state.running),
      maxStride: mix((g) => g.maxStride) * MathUtils.lerp(1 + steps.length, 1, state.running) * MathUtils.lerp(1, duck.stride, state.duck) * (isFacingView ? share('stride') : 1),
      minCadence: Math.max(mix((g) => g.minCadence), isFacingView && state.speed > 0.05 ? motion.asideCadence * Math.sqrt(Math.max(0, 1 - ahead * ahead)) : 0),
      stepHeight: mix((g) => g.stepHeight) * MathUtils.lerp(1, MathUtils.lerp(motion.run.jog, 1, state.sprinting), state.running)
        + steps.height * (1 - state.running),
    };
    const tightness = dt > 0 ? Math.min(1, Math.abs(turned) / (turnRate * RADIANS * dt)) : 0;
    // turning on the spot it takes quicker steps, so the feet keep up
    // on steps a leg swings longer: it has further to bend
    const cadence = Math.max(cadenceFor(gait, state.speed) * (1 - STAIR_PACE * onFlight), tightness * motion.turnCadence);
    const isMoving = state.speed > 0.05 || Math.abs(turned) > 1e-3;
    const side = hit.crossVectors(WORLD_UP, forward);
    const isApart = footwork.feet.some(({ point, definition: foot }) =>
      from.copy(girdle.point).addScaledVector(side, foot.rest.x).addScaledVector(forward, foot.rest.z).setY(point.y).distanceTo(point) > SETTLED);
    const advance = isMoving || isApart || footwork.feet.some((foot) => foot.isSwinging) ? cadence * dt : 0;
    state.cycle += advance;
    curving = tightness;
    // eased: the input turns in jumps, a tick with all of it and one with none
    state.turning += ((dt > 0 ? turned / dt : 0) - state.turning) * Math.min(1, TURN_EASE * dt);
    const stance = ((1 - gait.swingFraction) / cadence) * MathUtils.lerp(1, motion.run.reach, state.running);
    // facing the view it goes where it does not face: not planned yet
    state.plan = state.speed > PLAN_FROM && advance > 0 && !isFacingView ? planFootsteps(surface, planned, {
      position: from.copy(position).setY(under), heading: state.heading, turning: state.turning, turnLeft: aim ? wrapAngle(Math.atan2(aim.x, aim.z) - state.heading) : 0, speed: state.speed, goal, acceleration: goal > state.speed ? up / dt : down / dt,
      cycle: state.cycle, cadence, swingFraction: gait.swingFraction, stance, shorten: SHORTEN * (1 - state.running),
    }) : [];
    footwork.update(dt, girdle, girdle, {
      cycle: state.cycle, phases: BIPED_PHASES, gait, cadence, speed: state.speed, travel: isFacingView ? state.way : undefined, isMoving, isSprinting: false, curving: tightness,
      stance,
      hold: state.hold,
      planned: state.plan.length === 0 ? undefined : (i) => {
        const step = state.plan.find((each) => each.foot === i);
        // a step the leg could not take from here is left to the search
        return step?.isSound && Math.abs(step.point.y - under) <= motion.stepOver ? step.point : null;
      },
      isClearing: true,
      settle: SETTLED,
    });

    const ease = Math.min(1, EASE * dt);
    state.stride = stridePhase(dt, advance, footwork.feet.map((foot) => foot.isSwinging));
    /** how much of it goes ahead: trunk and arms swing and the feet roll by that */
    const onward = state.way.dot(forward);
    const swung = onward > 0 ? onward : -onward / 2;
    state.gaitShare += (Math.min(1, state.speed / motion.walk.speed) * swung - state.gaitShare) * ease;
    footwork.feet.forEach((foot, i) => {
      const sole = state.soles[i]!;
      if (foot.isSwinging) {
        const difference = state.heading + foot.definition.side * steps.toeOut * RADIANS - sole.heading;
        sole.heading += wrapAngle(difference) * ease;
      }
      /** how far ahead of its place the foot is */
      const ahead = from.subVectors(foot.point, girdle.point).dot(forward) - foot.definition.rest.z;
      const push = MathUtils.smoothstep(-ahead, 0.05, 0.35) * MathUtils.lerp(motion.roll.push, motion.run.push, state.running);
      // running it lands flat on the ball
      const strike = MathUtils.smoothstep(ahead, 0.1, 0.35) * motion.roll.strike * (1 - state.running);
      const wanted = (push - strike) * RADIANS * Math.min(1, state.speed / motion.walk.speed) * Math.max(0, onward);
      sole.roll += (wanted - sole.roll) * ease;
      sole.normal.lerp(foot.normal.y > 0.7 ? foot.normal : WORLD_UP, ease).normalize();
    });

    // as high as both legs still reach their ankles, from the hip joints as the pelvis is shifted, turned and rolled
    const channel = (name: GaitChannelName) => sampleChannel(state.style, name, state.stride, state.gaitShare * state.bodyMotion);
    const walking = 1 - state.running;
    orientPelvis(state.heading, channel('pelvisTurn'), channel('pelvisRoll') * walking, pelvis);
    const hips = from.copy(girdle.point).addScaledVector(side, channel('weightShift') * walking)
      .addScaledVector(forward, -duck.back * state.duck);
    // down on bent knees, lowest over the standing foot and highest in flight
    const flight = gait.swingFraction / 2 - 0.25;
    const bounce = Math.cos(4 * Math.PI * (state.cycle - flight)) * motion.run.bounce;
    const base = girdle.point.y - motion.run.squat * state.running - channel('hipDip') * walking - duck.depth * state.duck;
    state.bounceHeight = bounce * state.running;
    let highest = base;
    footwork.feet.forEach((foot, i) => {
      const { ankle } = footOf(i);
      // a planned step makes room for itself as it comes: the hips are low enough before it lands
      if (foot.isSwinging && foot.isScheduled && state.running < 0.5) {
        ankle.add(foot.foothold).sub(foot.point);
        const coming = MathUtils.smoothstep(foot.progress, 0.3, 0.9);
        const left = (1 - foot.progress) * foot.duration;
        const { thigh, shank } = legs[i]!;
        const reach = (lengthOf(thigh) + lengthOf(shank)) * KNEE_SOFT;
        joint.set(foot.definition.mount.x, 0, 0).applyQuaternion(pelvis).add(hips).addScaledVector(state.way, state.speed * left);
        const flat = Math.hypot(joint.x - ankle.x, joint.z - ankle.z);
        const room = ankle.y - (joint.y - hips.y) + Math.sqrt(Math.max(0, reach ** 2 - flat ** 2));
        highest = Math.min(highest, MathUtils.lerp(highest, Math.max(room, base - ROOM_SINK), coming));
        return;
      }
      // a foot lifted from behind, or in the air while running, does not hold the pelvis down
      if (foot.isSwinging && (state.running > 0.5 || joint.subVectors(foot.point, hips).dot(forward) < 0)) return;
      const { thigh, shank } = legs[i]!;
      const reach = (lengthOf(thigh) + lengthOf(shank)) * KNEE_SOFT;
      joint.set(foot.definition.mount.x, 0, 0).applyQuaternion(pelvis).add(hips);
      const flat = Math.hypot(joint.x - ankle.x, joint.z - ankle.z);
      highest = Math.min(highest, ankle.y - (joint.y - hips.y) + Math.sqrt(Math.max(0, reach ** 2 - flat ** 2)));
    });
    const fastest = FASTEST_RISE * dt;
    highest = Math.min(base, highest - state.bounceHeight);
    state.rise += MathUtils.clamp((highest - state.rise) * Math.min(1, 2 * EASE * dt), -fastest, fastest);
  };
}
