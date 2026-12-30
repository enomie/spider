/** Poses the skeleton over hips and feet: trunk and arms against the legs, the knees bent to the ankles. */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Surface } from '../surface';
import type { GaitChannelName } from '../../shared/skeleton/gait-style';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { Girdle } from './body-path';
import { orientPelvis, sampleChannel } from './gait-channels';
import { addAngles, createGrasp } from './grasp';
import { createLimbSolver } from './living-limbs';
import { createBoneSwing, lay } from './limbs';
import { createLegSwing } from './upright-swing';
import type { Foot } from './footwork';
import { computePose, type JointAngles, type Segment, type SegmentPose } from './skeleton';
import type { createArms } from './upright-arms';
import type { UprightBones } from './upright-bones';
import type { createClimb } from './upright-climb';
import type { createRockedFeet } from './upright-feet';
import type { createIdle } from './idle';
import type { createLeap } from './upright-leap';
import type { createMantle } from './upright-mantle';
import type { UprightState } from './upright-state';
import { SIDES } from './upright-shared';
import { RADIANS, WORLD_UP } from '../math';

/** which way the side angle of a joint goes to raise the left of the trunk, and to take an arm out */
const LEFT_UP = 1;
const AWAY = -1;
/** how far over and under the toe tips the ground is looked for, meters */
const TOE_LIFT = 0.15;
/** how far the ankle of a swinging leg passes over the ground in mid swing, on top of its height standing, meters */
const CLEAR = 0.07;
/** how far below it that ground is looked for */
const DROP_LOOK = 1;
/** ground this far above the line from where a step began to where it ends is something in the way */
const OVER = 0.04;

export interface PoseOptions {
  surface: Surface;
  segments: readonly Segment[];
  bones: UprightBones;
  /** the hips */
  girdle: Girdle;
  state: UprightState;
  arms: ReturnType<typeof createArms>;
  footOf: ReturnType<typeof createRockedFeet>;
  idle: ReturnType<typeof createIdle>;
  leap: ReturnType<typeof createLeap>;
  mantle: ReturnType<typeof createMantle>;
  climb: ReturnType<typeof createClimb>;
  feet: readonly Foot[];
}

export function createPose({ surface, segments, bones, girdle, state, arms, footOf, idle, leap, mantle, climb, feet }: PoseOptions) {
  const motion = HUMANOID_MOTION;
  const { legs, lengthOf } = bones;
  const solve = createLimbSolver(segments);
  const grasp = createGrasp(segments, legs.map(({ meta, toes }, i) => ({ side: SIDES[i]!, isFront: false, meta, toes })), surface);
  const damp = createBoneSwing();
  const swung = SIDES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  const absorbed = new Vector3();
  const joints = legs.map(({ thigh, shank }) => createLegSwing({ upper: lengthOf(thigh), lower: lengthOf(shank) }));

  const inPelvis = new Quaternion();
  /** turns the direction of a thigh back into the range of its hip; `outward` is the side its leg is on */
  const limitHip = (way: Vector3, pelvis: Quaternion, outward: number): Vector3 => {
    const { flex, out } = motion.hip;
    way.normalize().applyQuaternion(inPelvis.copy(pelvis).invert());
    const aside = MathUtils.clamp(Math.asin(MathUtils.clamp(way.x * outward, -1, 1)), out[0] * RADIANS, out[1] * RADIANS);
    const forward = MathUtils.clamp(Math.atan2(way.z, -way.y), flex[0] * RADIANS, flex[1] * RADIANS);
    return way.set(outward * Math.sin(aside), -Math.cos(aside) * Math.cos(forward), Math.cos(aside) * Math.sin(forward)).applyQuaternion(pelvis);
  };

  return (posed: JointAngles = {}): SegmentPose[] => {
    const { run } = motion;
    const amount = state.gaitShare * state.bodyMotion;
    const channel = (name: GaitChannelName, on = 0) => sampleChannel(state.style, name, state.stride + on, amount);
    const walking = 1 - state.running;
    const pelvisTurn = channel('pelvisTurn');
    const pelvisRoll = channel('pelvisRoll') * walking;
    const chestTurn = channel('chestTurn');
    const chestRoll = channel('chestRoll') * walking;
    const { coil, spread } = leap;
    const { crouch } = motion.jump;
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(posed)) if (own) moved[name] = { ...own };
    const bend = (name: string, angles: NonNullable<JointAngles[string]>) => (moved[name] = addAngles(moved[name] ?? posed[name.replace(/(Left|Right)$/, '')], angles));
    // into the climb, and a little back on the way down
    const lean = (state.slope / RADIANS) * (state.slope > 0 ? motion.lean.up : motion.lean.down)
      + MathUtils.lerp(run.lean[0], run.lean[1], state.sprinting) * state.running + crouch.lean * coil + channel('lean') + motion.duck.lean * state.duck + (mantle.ledge ? mantle.state.lean : climb.isClimbing ? climb.state.lean : 0);
    // up a slope it bends over from the hips, and the arms hang toward the ground
    const stoop = motion.stoop.lean * Math.min(1, state.steepness / RADIANS / motion.stoop.onFours);
    // chest against pelvis, half in each joint of the back; the head stays level and looks ahead
    for (const name of ['lowerBack', 'chest']) bend(name, { twist: (pelvisTurn - chestTurn) / 2, side: (LEFT_UP * (chestRoll - pelvisRoll)) / 2, bend: lean / 2 });
    for (const name of ['neck1', 'neck2']) bend(name, { twist: chestTurn / 2, side: (-LEFT_UP * chestRoll) / 2, bend: -(lean + stoop) / 2 });
    for (const [i, name] of SIDES.entries()) {
      // the right arm half a stride after the left
      const half = i / 2;
      // as strong as walked, or as the run sets it
      const wave = Math.cos(2 * Math.PI * (state.stride + half - state.style.channels.armSwing.shift));
      const back = MathUtils.lerp(channel('armSwing', half), wave * run.arms.swing * amount, state.running);
      const elbow = MathUtils.lerp(motion.arms.elbow + channel('elbow', half), run.arms.elbow + Math.max(0, -wave) * run.arms.lift * amount, state.running);
      bend(`upperArm${name}`, { bend: back - motion.duck.arms * state.duck + crouch.arms * coil - motion.jump.arms * spread - stoop, side: AWAY * channel('armAway', half) });
      bend(`forearm${name}`, { bend: -elbow - motion.duck.elbow * state.duck });
    }
    const still = idle.read(state.bodyMotion);
    for (const [name, angles] of Object.entries(still.angles)) bend(name, angles);
    const side = new Vector3(Math.cos(state.heading), 0, -Math.sin(state.heading));
    const root = girdle.point.clone().addScaledVector(side, channel('weightShift') * walking + still.sway).setY(state.rise + state.bounceHeight - crouch.depth * coil)
      .add(leap.offset(absorbed))
      .addScaledVector(new Vector3(Math.sin(state.heading), 0, Math.cos(state.heading)), -motion.duck.back * state.duck);
    // and standing, the hip over the free foot drops
    const orientation = orientPelvis(state.heading, pelvisTurn, pelvisRoll + still.roll, new Quaternion());
    orientation.premultiply(new Quaternion().setFromAxisAngle(side, stoop * RADIANS));
    const posedSkeleton = computePose(segments, moved, root, orientation);

    const ahead = new Vector3(Math.sin(state.heading), 0, Math.cos(state.heading));
    const frame = new Quaternion().setFromAxisAngle(WORLD_UP, state.heading);
    legs.forEach(({ thigh, shank, meta, toes }, i) => {
      const hip = posedSkeleton[thigh]!.start;
      const foot = footOf(i);
      // the knees ahead, turned out to get a leg over a ledge
      const pole = ahead.clone();
      const splay = mantle.ledge ? mantle.state.splay : climb.isClimbing ? climb.state.splay : 0;
      pole.addScaledVector(new Vector3().crossVectors(WORLD_UP, ahead), (i === 0 ? 1 : -1) * 2 * splay);
      const step = feet[i]!;
      const toHeading = frame.clone().invert();
      if (step.isSwinging && step.isScheduled && !leap.isAirborne) {
        // where its ankle belongs as it comes down, from where the hip will be then
        const left = (1 - step.progress) * step.duration;
        const landing = step.foothold.clone().add(foot.ankle).sub(step.point).sub(hip).addScaledVector(ahead, -state.speed * left);
        const rise = step.foothold.y - (state.position.y + bones.radius);
        const arch = foot.ankle.y - foot.ball.y + bones.radius;
        const from = hip.clone();
        const isClear = (share: number, way: Vector3): boolean => {
          // where hip and ankle will be then
          const point = way.clone().applyQuaternion(frame).add(from).addScaledVector(ahead, state.speed * (share - step.progress) * step.duration);
          const ground = surface.groundBelow(point, motion.stepOver, DROP_LOOK);
          const level = MathUtils.lerp(step.from.y, step.foothold.y, share) - bones.radius;
          return ground === null || ground < level + OVER || point.y >= ground + arch + CLEAR * Math.sin(Math.PI * share);
        };
        const way = joints[i]!.swing(
          { progress: step.progress, duration: step.duration, speed: state.speed }, landing.applyQuaternion(toHeading), rise, isClear, new Vector3(),
        ).applyQuaternion(frame);
        const ankle = way.add(hip);
        foot.ball.add(ankle).sub(foot.ankle);
        foot.ankle.copy(ankle);
      }
      const [bent, reached] = solve(posedSkeleton, thigh, shank, hip, foot.ankle, pole);
      const own = swung[i]!;
      // whatever the foot asks for, the thigh stays within what a hip can turn
      const way = damp(own.upper, bent.clone().sub(hip), frame, state.elapsed);
      const knee = limitHip(way, orientation, Math.sign(hip.clone().sub(root).dot(side))).multiplyScalar(lengthOf(thigh)).add(hip);
      const ankle = damp(own.lower, reached.sub(bent), frame, state.elapsed).multiplyScalar(lengthOf(shank)).add(knee);
      const ball = foot.ball.clone().sub(ankle).setLength(lengthOf(meta)).add(ankle);
      posedSkeleton[thigh] = lay(posedSkeleton[thigh]!, hip, knee);
      posedSkeleton[shank] = lay(posedSkeleton[shank]!, knee, ankle);
      posedSkeleton[meta] = lay(posedSkeleton[meta]!, ankle, ball);
      state.shown[i] = ball.clone();
      if (!step.isSwinging) joints[i]!.stand(ankle.clone().sub(hip).applyQuaternion(toHeading));
      // the toes lie on what is under them, not in it
      const toward = foot.toward.clone();
      const tip = ball.clone().addScaledVector(toward, motion.footwork.toeReach!);
      const ground = surface.groundBelow(tip, TOE_LIFT, TOE_LIFT);
      if (ground !== null && ground + bones.radius > tip.y) toward.copy(tip).setY(ground + bones.radius).sub(ball).normalize();
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, ball, ball.clone().addScaledVector(toward, lengthOf(toes)));
    });
    const { elapsed } = state;
    state.elapsed = 0;
    arms.hold(posedSkeleton, ahead);
    arms.turnPalms(posedSkeleton, ahead);
    // the toes go along with the balls of the feet, the fingers with the hands, closing on a ledge
    const surfaceUp = climb.isClimbing ? ahead.clone().negate() : WORLD_UP;
    const holds = bones.arms.map(() => ({ hold: arms.gripShare, normal: surfaceUp, isSeeking: true }));
    const grip = { ...moved, ...arms.hands.gripAngles(moved, holds, motion.mantle.fingers) };
    // what holds nothing hangs loosely curled; a grip takes over from there
    const { fingers, thumb, running } = motion.relaxedHand;
    const loose = (1 - arms.gripShare) * MathUtils.lerp(1, running, state.running);
    for (const name of SIDES) {
      const joints = [
        ...fingers.flatMap((bends, i) => ['frontDigit', 'frontMiddle', 'frontTips'].map((bone, j) => [`${bone}${i + 1}${name}`, bends[j]!] as const)),
        ...['thumb', 'thumbMiddle', 'thumbTip'].map((bone, j) => [`${bone}${name}`, thumb[j]!] as const),
      ];
      for (const [id, degrees] of joints) grip[id] = addAngles(grip[id], { bend: degrees * loose });
    }
    const shaped = computePose(segments, grip, root, orientation, posedSkeleton, new Set([...grasp.digits, ...arms.hands.digits]));
    arms.hands.layOn(shaped, holds, elapsed);
    return shaped;
  };
}
