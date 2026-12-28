/**
 * One that walks upright on two legs: the hips follow the ground, the footwork places the feet, and this poses the
 * skeleton over both, the feet rolling from heel to toe and the arms swinging against the legs.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { cadenceFor } from '../gait';
import type { GaitDefinition } from '../../shared/creature-definition';
import { createSurface } from '../surface';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import { createGirdle } from './body-path';
import { createFootwork, type FootDefinition } from './footwork';
import { addAngles, createGrasp } from './grasp';
import { createClimb } from './upright-climb';
import { createIdle } from './upright-idle';
import { createLeap } from './upright-leap';
import { createMantle } from './upright-mantle';
import { bendLeg, createBoneSwing, lay } from './limbs';
import type { MoveInput } from './locomotion';
import { computePose, measureGroundOffset, type JointAngles, type Segment, type SegmentPose } from './skeleton';

const RADIANS = Math.PI / 180;
const LATERAL = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
const TICK = 1 / 120;
const MAX_FRAME = 0.1;
/** from the ball of the foot back to where the heel strikes, meters */
const HEEL = 0.17;
/** share of the leg's length the footwork may stretch to: rocking onto ball and heel adds to it */
const REACH = 1.15;
/** how fast the pelvis, the arms and the feet follow, per second */
const EASE = 14;
/** a standing foot this far from its place is brought there, meters */
const SETTLED = 0.09;
/** how far before what it cannot walk it stops, the spacing of the looks, and the deepest step down, meters */
const AHEAD = 0.5;
const SAMPLE = 0.15;
const DROP = 0.5;
/** fastest a gripping hand is shown to move, meters per second */
const HAND_SPEED = 4;
/** how high above the ground it looks for ground ahead, and for what its head would hit, meters */
const LOOK_FROM = 1.2;
const HEAD = 1.6;
/** half the distance over which the slope under it is measured, meters */
const SPAN = 0.3;
/** fastest the pelvis moves up or down, meters per second */
const FASTEST_RISE = 1.2;
const SIDES = ['Left', 'Right'] as const;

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
  const at = (id: string) => segments.findIndex((s) => s.id === id);
  const restPose = computePose(segments, {}, new Vector3(0, definition.rootHeight, 0));
  const lift = measureGroundOffset(segments, restPose, () => 0);
  const legs = SIDES.map((side) => ({
    thigh: at(`thigh${side}`), shank: at(`shank${side}`), meta: at(`metatarsus${side}`), toes: at(`hindToes${side}`),
  }));
  const lengthOf = (i: number) => segments[i]!.definition.length;
  /** of the hip joints over the ground, standing */
  const height = restPose[legs[0]!.thigh]!.start.y + lift;
  /** from the ankle to the ball of the foot as it stands flat, in body space */
  const arch = restPose[legs[0]!.meta]!.end.clone().sub(restPose[legs[0]!.meta]!.start);
  const radius = segments[legs[0]!.toes]!.definition.thickness[0];

  const feet = legs.map(({ thigh, shank, meta, toes }, i): FootDefinition => {
    const toe = restPose[toes]!.start;
    return {
      isFront: false,
      side: i === 0 ? 1 : -1,
      rest: { x: toe.x, z: toe.z, height: radius },
      mount: new Vector3(restPose[thigh]!.start.x, 0, 0),
      length: (lengthOf(thigh) + lengthOf(shank) + lengthOf(meta)) * REACH,
    };
  });

  const surface = createSurface(rapier, world);
  const footwork = createFootwork(surface, feet, height, motion.footwork);
  /** the hips: both girdles of the footwork */
  const girdle = createGirdle();
  const ground = surface.groundBelow(start, 2) ?? start.y;
  girdle.point.set(start.x, ground + height, start.z);
  girdle.forward.set(Math.sin(facingWay), 0, Math.cos(facingWay));
  footwork.place(girdle, girdle);

  const position = new Vector3();
  const center = new Vector3();
  let heading = facingWay;
  let speed = 0;
  let cycle = 0;
  /** of the pelvis: over the ground, to the side, and how far one leg leads, -1..1, positive the left */
  let rise = girdle.point.y;
  let sway = 0;
  let lead = 0;
  /** per foot: the way it points, which it keeps while it stands, and how far it is rocked onto its ball */
  const soles = SIDES.map(() => ({ heading: facingWay, roll: 0, normal: new Vector3(0, 1, 0) }));
  let slope = 0;
  /** 0 walking .. 1 running, by the speed, and how far toward a sprint */
  let running = 0;
  let sprinting = 0;
  let runSpeed: number = motion.run.speed;
  /** how much the upper body moves: 0 stiff, 1 as meant */
  let bodyMotion = 1;
  /** of the pelvis in step with the run, meters */
  let bounceHeight = 0;
  let facing = 1;
  const read = () => {
    center.copy(girdle.point);
    position.copy(girdle.point).setY(girdle.point.y - height);
  };
  read();

  const grasp = createGrasp(segments, legs.map(({ meta, toes }, i) => ({ side: SIDES[i]!, isFront: false, meta, toes })), surface);
  const damp = createBoneSwing();
  const swung = SIDES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  let elapsed = 0;
  const leap = createLeap({ surface, footwork, girdle, height });
  const absorbed = new Vector3();
  const idle = createIdle();
  const mantle = createMantle({ surface, footwork, girdle, height });
  const climb = createClimb({ surface, footwork, girdle, height });
  /** how far the hands hold on, 0..1, and where they are shown, from the hips: eased from one way of holding to the next */
  let gripShare = 0;
  /** how far the hands hold a face upright rather than the top of a ledge, 0..1 */
  let wallShare = 0;
  const grips = SIDES.map(() => new Vector3());
  const arms = SIDES.map((name) => ({
    blade: at(`shoulderBlade${name}`), upper: at(`upperArm${name}`), lower: at(`forearm${name}`), meta: at(`metacarpus${name}`), toes: at(`frontToes${name}`),
  }));
  const hands = createGrasp(segments, arms.map(({ meta, toes }, i) => ({ side: SIDES[i]!, isFront: true, meta, toes })), surface);

  const forward = new Vector3();
  const from = new Vector3();
  const to = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  /** whether a rise too high to step onto, a slope too steep or something at head height lies ahead */
  const isBlocked = (): boolean => {
    // far enough to stop in
    const far = speed ** 2 / (2 * motion.run.brake) + AHEAD;
    from.copy(position).addScaledVector(UP, HEAD);
    if (surface.cast(from, to.copy(from).addScaledVector(forward, far), hit)) return true;
    let level = position.y;
    let steep = 0;
    for (let ahead = SAMPLE; ahead <= far; ahead += SAMPLE) {
      // a face higher than a step, however high and thin: the look from above would start inside it
      from.copy(position).addScaledVector(forward, ahead - SAMPLE).setY(level + motion.stepOver);
      if (surface.cast(from, to.copy(from).addScaledVector(forward, SAMPLE), hit)) return true;
      from.copy(position).addScaledVector(forward, ahead).setY(level + LOOK_FROM);
      // a deep drop it walks off, and falls
      if (!surface.cast(from, to.copy(from).setY(level - DROP), hit, normal)) return false;
      if (hit.y - level > motion.stepOver) return true;
      // one steep spot is the side of something low; two in a row are a slope
      steep = normal.y < Math.cos(motion.steepest * RADIANS) && hit.y > level + 0.02 ? steep + 1 : 0;
      if (steep > 1) return true;
      level = hit.y;
    }
    return false;
  };

  /** of the ground along the way, radians, positive uphill */
  const measureSlope = (): number => {
    const [near, far] = [-SPAN, SPAN].map((ahead) =>
      surface.groundBelow(from.copy(position).addScaledVector(forward, ahead), motion.stepOver * 2, DROP));
    return near == null || far == null ? 0 : Math.atan2(far - near, 2 * SPAN);
  };

  const step = (dt: number, input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    let turned = 0;
    forward.set(Math.sin(heading), 0, Math.cos(heading));
    easeGrip(dt);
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
    leap.step(dt, forward, speed, input.isSprinting ?? false);
    idle.step(dt, strength === 0 && speed < 0.05 && leap.coil === 0 && !leap.isAirborne && !footwork.feet.some((foot) => foot.isSwinging));
    if (leap.isAirborne) {
      fly(dt);
      return;
    }
    if (strength > 0) {
      const difference = Math.atan2(input.x, input.z) - heading;
      const shortest = Math.atan2(Math.sin(difference), Math.cos(difference));
      const most = motion.turnRate * RADIANS * dt;
      turned = MathUtils.clamp(shortest, -most, most);
      heading += turned;
      // far off its way it turns first, then sets off
      facing = Math.max(0, 2 * Math.cos(shortest) - 1);
    }
    forward.set(Math.sin(heading), 0, Math.cos(heading));
    girdle.forward.copy(forward);
    slope += (measureSlope() - slope) * Math.min(1, EASE / 2 * dt);
    const climbing = Math.min(1, Math.abs(slope) / (motion.steepest * RADIANS));
    const fast = input.isSprinting ? runSpeed : motion.walk.speed;
    const blocked = isBlocked();
    // gathering itself from a stand it stays where it is
    const goal = blocked || (leap.coil > 0 && speed < motion.walk.speed / 2) ? 0 : strength * facing * fast * (1 - climbing / 2);
    const up = (running > 0 ? motion.run.acceleration : motion.walk.acceleration) * dt;
    const down = (blocked || running > 0 ? motion.run.brake : motion.walk.acceleration) * dt;
    speed += MathUtils.clamp(goal - speed, -down, up);
    running = MathUtils.smoothstep(speed, ...motion.run.from);
    sprinting = MathUtils.clamp((speed - motion.run.from[1]) / (motion.run.speed - motion.run.from[1]), 0, 1);
    girdle.point.addScaledVector(forward, speed * dt);
    read();
    // between the ground under the hips and that under the feet, so a step does not throw them up
    const below = surface.groundBelow(position, motion.stepOver * 2, DROP);
    if (below === null || below < position.y - motion.stepOver) {
      leap.fall(forward, speed);
      return;
    }
    {
      const under = footwork.feet.reduce((sum, foot) => sum + (foot.point.y - radius) / 2, 0);
      girdle.point.y += ((below + under) / 2 + height - girdle.point.y) * Math.min(1, EASE / 2 * dt);
    }
    read();

    const { phases } = motion.walk;
    const mix = (of: (gait: GaitDefinition) => number) => MathUtils.lerp(of(motion.walk.gait), of(motion.run.gait), running);
    const gait: GaitDefinition = {
      ...motion.walk.gait,
      swingFraction: mix((g) => g.swingFraction),
      maxStride: mix((g) => g.maxStride),
      minCadence: mix((g) => g.minCadence),
      stepHeight: mix((g) => g.stepHeight) * MathUtils.lerp(1, MathUtils.lerp(motion.run.jog, 1, sprinting), running),
    };
    const tightness = dt > 0 ? Math.min(1, Math.abs(turned) / (motion.turnRate * RADIANS * dt)) : 0;
    // turning on the spot it takes quicker steps, so the feet keep up
    const cadence = Math.max(cadenceFor(gait, speed), tightness * motion.turnCadence);
    const isMoving = speed > 0.05 || Math.abs(turned) > 1e-3;
    const side = hit.crossVectors(UP, forward);
    const isApart = footwork.feet.some(({ point, definition: foot }) =>
      from.copy(girdle.point).addScaledVector(side, foot.rest.x).addScaledVector(forward, foot.rest.z).setY(point.y).distanceTo(point) > SETTLED);
    if (isMoving || isApart || footwork.feet.some((foot) => foot.isSwinging)) cycle += cadence * dt;
    footwork.update(dt, girdle, girdle, {
      cycle, phases, gait, cadence, speed, isMoving, isSprinting: false, curving: tightness,
      stance: ((1 - gait.swingFraction) / cadence) * MathUtils.lerp(1, motion.run.reach, running),
      isClearing: true,
    });

    const ease = Math.min(1, EASE * dt);
    const [left, right] = footwork.feet as [(typeof footwork.feet)[number], (typeof footwork.feet)[number]];
    lead += (MathUtils.clamp(from.subVectors(left.point, right.point).dot(forward) / gait.maxStride, -1, 1) - lead) * ease;
    // over the foot that stands
    const over = left.isSwinging === right.isSwinging ? 0 : left.isSwinging ? -1 : 1;
    sway += (over * motion.hips.sway - sway) * ease * 0.6;
    footwork.feet.forEach((foot, i) => {
      const sole = soles[i]!;
      if (foot.isSwinging) {
        const difference = heading - sole.heading;
        sole.heading += Math.atan2(Math.sin(difference), Math.cos(difference)) * ease;
      }
      /** how far ahead of its place the foot is */
      const ahead = from.subVectors(foot.point, girdle.point).dot(forward) - foot.definition.rest.z;
      const push = MathUtils.smoothstep(-ahead, 0.05, 0.35) * MathUtils.lerp(motion.roll.push, motion.run.push, running);
      // running it lands flat on the ball
      const strike = MathUtils.smoothstep(ahead, 0.1, 0.35) * motion.roll.strike * (1 - running);
      const wanted = (push - strike) * RADIANS * Math.min(1, speed / motion.walk.speed);
      sole.roll += (wanted - sole.roll) * ease;
      sole.normal.lerp(foot.normal.y > 0.7 ? foot.normal : UP, ease).normalize();
    });

    // as high as both legs still reach their ankles
    const hips = from.copy(girdle.point).addScaledVector(side, sway);
    // down on bent knees, lowest over the standing foot and highest in flight
    const flight = gait.swingFraction / 2 - 0.25;
    const bounce = Math.cos(4 * Math.PI * (cycle - flight)) * motion.run.bounce;
    const base = girdle.point.y - motion.run.squat * running;
    bounceHeight = bounce * running;
    let highest = base;
    footwork.feet.forEach((foot, i) => {
      // running, a foot in the air does not hold the pelvis down
      if (running > 0.5 && foot.isSwinging) return;
      const { ankle } = footOf(i);
      const { thigh, shank } = legs[i]!;
      const reach = (lengthOf(thigh) + lengthOf(shank)) * 0.998;
      const flat = Math.hypot(hips.x + side.x * foot.definition.mount.x - ankle.x, hips.z + side.z * foot.definition.mount.x - ankle.z);
      highest = Math.min(highest, ankle.y + Math.sqrt(Math.max(0, reach ** 2 - flat ** 2)));
    });
    const fastest = FASTEST_RISE * dt;
    highest = Math.min(base, highest - bounceHeight);
    rise += MathUtils.clamp((highest - rise) * Math.min(1, 2 * EASE * dt), -fastest, fastest);
  };

  /** one tick off the ground: the hips and feet go where the leap takes them */
  const fly = (dt: number): void => {
    // how far the pelvis was off its place as it left the ground, given up in the air
    const carried = rise + bounceHeight - girdle.point.y;
    const landed = leap.fly(dt, speed);
    forward.copy(girdle.forward);
    heading = Math.atan2(forward.x, forward.z);
    if (landed !== null) speed = landed;
    read();
    rise = girdle.point.y + (landed === null ? carried * Math.exp(-EASE * dt) : 0);
    bounceHeight = 0;
    sway *= 1 - Math.min(1, EASE * dt);
    lead *= 1 - Math.min(1, EASE * dt);
    for (const sole of soles) {
      sole.heading = heading;
      sole.roll += ((leap.isAirborne ? motion.roll.strike * RADIANS : 0) - sole.roll) * Math.min(1, EASE * dt);
      sole.normal.lerp(UP, Math.min(1, EASE * dt)).normalize();
    }
  };

  /** the hands come onto what holds them and off it again without a jump */
  const easeGrip = (dt: number): void => {
    const holding = mantle.ledge ? mantle : climb.isClimbing ? climb : null;
    const wanted = holding?.state.hands ?? 0;
    const before = gripShare;
    gripShare += MathUtils.clamp(wanted - gripShare, -4 * dt, 4 * dt);
    wallShare += MathUtils.clamp((climb.isClimbing ? 1 : 0) - wallShare, -4 * dt, 4 * dt);
    if (!holding) return;
    const at = new Vector3();
    grips.forEach((shown, i) => {
      holding.handAt(i === 0 ? 1 : -1, at).sub(girdle.point);
      if (before === 0) shown.copy(at);
      else shown.add(at.sub(shown).clampLength(0, HAND_SPEED * dt));
    });
  };

  /** what every tick off its feet does to the rest of it */
  const offFeet = (dt: number): void => {
    forward.copy(girdle.forward);
    heading = Math.atan2(forward.x, forward.z);
    read();
    rise = girdle.point.y;
    bounceHeight = 0;
    speed = running = sprinting = sway = lead = slope = 0;
    idle.step(dt, false);
    leap.step(dt, forward, 0, false);
    for (const sole of soles) {
      sole.heading = heading;
      sole.roll *= 1 - Math.min(1, EASE * dt);
      sole.normal.lerp(UP, Math.min(1, EASE * dt)).normalize();
    }
  };

  /** one tick on a wall: the held direction into it goes up, away from it down */
  const scale = (dt: number, input: MoveInput): void => {
    const into = girdle.forward;
    const up = MathUtils.clamp(input.x * into.x + input.z * into.z, -1, 1);
    const along = MathUtils.clamp(input.x * into.z - input.z * into.x, -1, 1);
    const isDown = climb.step(dt, up, along);
    offFeet(dt);
    if (isDown) {
      climb.stop();
      footwork.place(girdle, girdle);
      return;
    }
    // the top within reach: over it
    if (up <= 0.2) return;
    const ledge = mantle.find(position, forward);
    if (ledge && ledge.edge.y - girdle.point.y <= HUMANOID_MOTION.mantle.hang) {
      mantle.start(ledge, { ...climb.state });
      climb.stop();
    }
  };

  /** one tick on a ledge: hips and feet go where the mantling takes them */
  const pullUp = (dt: number): void => {
    const end = mantle.step(dt);
    offFeet(dt);
    if (end === 'stands') footwork.place(girdle, girdle);
    else if (end === 'drops') leap.fall(forward, 0.8);
  };

  /** the arms reaching for the ledge, over their swing by how far the hands are on it */
  const hold = (poses: SegmentPose[], ahead: Vector3): void => {
    const share = gripShare;
    if (share <= 0) return;
    const side = new Vector3().crossVectors(UP, ahead);
    // the hand lies ahead over a ledge, and points up a wall
    const along = ahead.clone().addScaledVector(UP, -0.2).lerp(ahead.clone().multiplyScalar(0.3).add(UP), wallShare).normalize();
    arms.forEach(({ blade, upper, lower, meta, toes }, i) => {
      const sign = i === 0 ? 1 : -1;
      const held = grips[i]!.clone().add(girdle.point);
      // the wrist a hand's length behind the grip on a ledge, below it on a wall
      const wrist = held.clone()
        .addScaledVector(ahead, MathUtils.lerp(-0.07, -0.05, wallShare))
        .addScaledVector(UP, MathUtils.lerp(0.02, -0.06, wallShare));
      wrist.lerpVectors(poses[meta]!.start, wrist, share);
      // the shoulder goes up and forward after a hand that reaches high
      const { start: root, end: tip } = poses[blade]!;
      const raise = share * MathUtils.clamp((wrist.y - tip.y) / lengthOf(upper) + 0.5, 0, 1);
      const raised = tip.clone().sub(root).normalize().addScaledVector(UP, 0.4 * raise).addScaledVector(ahead, 0.15 * raise)
        .setLength(lengthOf(blade)).add(root);
      const shoulder = poses[upper]!.start.clone().add(raised).sub(tip);
      poses[blade] = lay(poses[blade]!, root, raised);
      // elbows out and down
      const pole = side.clone().multiplyScalar(sign).addScaledVector(UP, -0.6).addScaledVector(ahead, -0.4);
      const [elbow, reached] = bendLeg(shoulder, wrist, pole, lengthOf(upper), lengthOf(lower));
      const knuckle = reached.clone().addScaledVector(along, lengthOf(meta));
      knuckle.lerpVectors(poses[meta]!.end.clone().sub(poses[meta]!.start).add(reached), knuckle, share);
      poses[upper] = lay(poses[upper]!, shoulder, elbow);
      poses[lower] = lay(poses[lower]!, elbow, reached);
      poses[meta] = lay(poses[meta]!, reached, knuckle);
      const fingers = poses[toes]!.end.clone().sub(poses[toes]!.start).normalize().lerp(along, share).normalize();
      poses[toes] = lay(poses[toes]!, knuckle, knuckle.clone().addScaledVector(fingers, lengthOf(toes)));
    });
  };

  /** turns forearms and hands about themselves: palms to the thighs, or onto what they hold */
  const turnPalms = (poses: SegmentPose[], ahead: Vector3): void => {
    const side = new Vector3().crossVectors(UP, ahead);
    const holding = UP.clone().negate().lerp(ahead, wallShare).normalize();
    arms.forEach(({ lower, meta, toes }, i) => {
      const wanted = side.clone().multiplyScalar(i === 0 ? -1 : 1).lerp(holding, gripShare).normalize();
      for (const part of [lower, meta, toes]) {
        const { orientation } = poses[part]!;
        const axis = new Vector3(0, 1, 0).applyQuaternion(orientation);
        // both as they lie across the bone
        const palm = new Vector3(0, 0, 1).applyQuaternion(orientation);
        const goal = wanted.clone().addScaledVector(axis, -wanted.dot(axis));
        if (goal.lengthSq() < 1e-4) continue;
        const angle = Math.atan2(new Vector3().crossVectors(palm, goal).dot(axis), palm.dot(goal));
        poses[part] = { ...poses[part]!, orientation: new Quaternion().setFromAxisAngle(axis, angle).multiply(orientation) };
      }
    });
  };

  const turn = new Quaternion();
  const pitch = new Quaternion();
  const yaw = new Quaternion();
  /** ankle, ball and the way the toes point of one foot, rocked about its ball or its heel */
  const footOf = (i: number): { ankle: Vector3; ball: Vector3; toward: Vector3 } => {
    const { heading: way, roll, normal: lie } = soles[i]!;
    // the sole lies on its surface
    turn.setFromUnitVectors(UP, lie).multiply(yaw.setFromAxisAngle(UP, way));
    pitch.setFromAxisAngle(LATERAL, roll);
    const toward = new Vector3(0, 0, 1).applyQuaternion(turn);
    const ball = footwork.feet[i]!.point.clone();
    if (roll < 0) {
      const heel = ball.clone().addScaledVector(toward, -HEEL);
      ball.copy(heel).add(new Vector3(0, 0, HEEL).applyQuaternion(pitch).applyQuaternion(turn));
      toward.set(0, 0, 1).applyQuaternion(pitch).applyQuaternion(turn);
    }
    const ankle = ball.clone().sub(arch.clone().applyQuaternion(pitch).applyQuaternion(turn));
    return { ankle, ball, toward };
  };

  const pose = (posed: JointAngles = {}): SegmentPose[] => {
    const { hips, run } = motion;
    const arm = (key: 'swing' | 'elbow' | 'lift') => MathUtils.lerp(motion.arms[key], run.arms[key], running);
    const { counter: against } = motion.arms;
    const walking = Math.min(1, speed / motion.walk.speed);
    const swing = lead * walking * bodyMotion;
    const { coil, spread } = leap;
    const { crouch } = motion.jump;
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(posed)) if (own) moved[name] = { ...own };
    const bend = (name: string, angles: NonNullable<JointAngles[string]>) => (moved[name] = addAngles(moved[name] ?? posed[name.replace(/(Left|Right)$/, '')], angles));
    const counter = (hips.twist + against) * swing;
    // into the climb, and a little back on the way down
    const lean = (slope / RADIANS) * (slope > 0 ? motion.lean.up : motion.lean.down)
      + MathUtils.lerp(run.lean[0], run.lean[1], sprinting) * running + crouch.lean * coil + (mantle.ledge ? mantle.state.lean : climb.isClimbing ? climb.state.lean : 0);
    bend('lowerBack', { twist: counter / 2, bend: lean / 2 });
    bend('chest', { twist: counter / 2, bend: lean / 2 });
    // the head looks ahead
    for (const name of ['neck1', 'neck2']) bend(name, { twist: (-against * swing) / 2, bend: -lean / 2 });
    for (const [i, name] of SIDES.entries()) {
      // back as the leg on its side goes ahead
      const back = (i === 0 ? 1 : -1) * swing;
      bend(`upperArm${name}`, { bend: back * arm('swing') + crouch.arms * coil - motion.jump.arms * spread });
      bend(`forearm${name}`, { bend: -arm('elbow') - Math.max(0, -back) * arm('lift') });
    }
    const still = idle.read(bodyMotion);
    for (const [name, angles] of Object.entries(still.angles)) bend(name, angles);
    const side = new Vector3(Math.cos(heading), 0, -Math.sin(heading));
    const root = girdle.point.clone().addScaledVector(side, sway + still.sway).setY(rise + bounceHeight - crouch.depth * coil)
      .add(leap.offset(absorbed));
    const orientation = new Quaternion().setFromAxisAngle(UP, heading - hips.twist * swing * RADIANS)
      // the hip over the free foot drops
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, still.roll * RADIANS));
    const posedSkeleton = computePose(segments, moved, root, orientation);

    const ahead = new Vector3(Math.sin(heading), 0, Math.cos(heading));
    const frame = new Quaternion().setFromAxisAngle(UP, heading);
    legs.forEach(({ thigh, shank, meta, toes }, i) => {
      const hip = posedSkeleton[thigh]!.start;
      const foot = footOf(i);
      // the knees ahead, turned out to get a leg over a ledge
      const pole = ahead.clone();
      const splay = mantle.ledge ? mantle.state.splay : climb.isClimbing ? climb.state.splay : 0;
      pole.addScaledVector(new Vector3().crossVectors(UP, ahead), (i === 0 ? 1 : -1) * 2 * splay);
      const [bent, reached] = bendLeg(hip, foot.ankle, pole, lengthOf(thigh), lengthOf(shank));
      const own = swung[i]!;
      const knee = damp(own.upper, bent.clone().sub(hip), frame, elapsed).multiplyScalar(lengthOf(thigh)).add(hip);
      const ankle = damp(own.lower, reached.sub(bent), frame, elapsed).multiplyScalar(lengthOf(shank)).add(knee);
      const ball = foot.ball.clone().sub(ankle).setLength(lengthOf(meta)).add(ankle);
      posedSkeleton[thigh] = lay(posedSkeleton[thigh]!, hip, knee);
      posedSkeleton[shank] = lay(posedSkeleton[shank]!, knee, ankle);
      posedSkeleton[meta] = lay(posedSkeleton[meta]!, ankle, ball);
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, ball, ball.clone().addScaledVector(foot.toward, lengthOf(toes)));
    });
    elapsed = 0;
    hold(posedSkeleton, ahead);
    turnPalms(posedSkeleton, ahead);
    // the toes go along with the balls of the feet, the fingers with the hands, closing on a ledge
    const holds = arms.map(() => ({ hold: gripShare, normal: UP }));
    const grip = { ...moved, ...hands.gripAngles(moved, holds, motion.mantle.fingers) };
    return computePose(segments, grip, root, orientation, posedSkeleton, new Set([...grasp.digits, ...hands.digits]));
  };

  return {
    /** the ground under the hips */
    position: position as Readonly<Vector3>,
    center: center as Readonly<Vector3>,
    feet: footwork.feet,
    get heading() {
      return heading;
    },
    get speed() {
      return speed;
    },
    /** off the ground: jumping, falling or on a ledge */
    get isAirborne() {
      return leap.isAirborne || mantle.ledge !== null || climb.isClimbing;
    },
    get isClimbing() {
      return mantle.ledge !== null || climb.isClimbing;
    },
    /** holds the jump key: gathers itself */
    charge(): void {
      if (!mantle.ledge && !climb.isClimbing) leap.charge();
    },
    cancelCharge(): void {
      leap.cancel();
    },
    canJump(point: Vector3, normal: Vector3): boolean {
      return leap.canJump(point, normal, speed);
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
    pose,
    takeImpact: () => leap.takeImpact(),
    /** meters per second with Shift */
    setRunSpeed(value: number): void {
      runSpeed = value;
    },
    setBackMotion(amount: number): void {
      bodyMotion = amount;
    },
    update(dt: number, input: MoveInput): void {
      if (dt <= 0) return;
      const frame = Math.min(dt, MAX_FRAME);
      elapsed += frame;
      const count = Math.ceil(frame / TICK - 1e-6);
      for (let i = 0; i < count; i++) step(frame / count, input);
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      girdle.point.x -= x;
      girdle.point.z -= z;
      footwork.shift(x, z);
      leap.shift(x, z);
      mantle.shift(x, z);
      climb.shift(x, z);
      read();
    },
  };
}
