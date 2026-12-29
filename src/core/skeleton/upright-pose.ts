/** Poses the skeleton over hips and feet: trunk and arms against the legs, the knees bent to the ankles. */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Surface } from '../surface';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { Girdle } from './body-path';
import { addAngles, createGrasp } from './grasp';
import { createLimbSolver } from './living-limbs';
import { createBoneSwing, lay } from './limbs';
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

const FORWARD = new Vector3(0, 0, 1);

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
}

export function createPose({ surface, segments, bones, girdle, state, arms, footOf, idle, leap, mantle, climb }: PoseOptions) {
  const motion = HUMANOID_MOTION;
  const { legs, lengthOf } = bones;
  const solve = createLimbSolver(segments);
  const grasp = createGrasp(segments, legs.map(({ meta, toes }, i) => ({ side: SIDES[i]!, isFront: false, meta, toes })), surface);
  const damp = createBoneSwing();
  const swung = SIDES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  const absorbed = new Vector3();

  return (posed: JointAngles = {}): SegmentPose[] => {
    const { hips, run } = motion;
    const arm = (key: 'swing' | 'elbow' | 'lift') => MathUtils.lerp(motion.arms[key], run.arms[key], state.running);
    const { counter: against } = motion.arms;
    const walking = Math.min(1, state.speed / motion.walk.speed);
    const swing = state.lead * walking * state.bodyMotion;
    const { coil, spread } = leap;
    const { crouch } = motion.jump;
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(posed)) if (own) moved[name] = { ...own };
    const bend = (name: string, angles: NonNullable<JointAngles[string]>) => (moved[name] = addAngles(moved[name] ?? posed[name.replace(/(Left|Right)$/, '')], angles));
    const counter = (hips.twist + against) * swing;
    // into the climb, and a little back on the way down
    const lean = (state.slope / RADIANS) * (state.slope > 0 ? motion.lean.up : motion.lean.down)
      + MathUtils.lerp(run.lean[0], run.lean[1], state.sprinting) * state.running + crouch.lean * coil + (mantle.ledge ? mantle.state.lean : climb.isClimbing ? climb.state.lean : 0);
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
    const still = idle.read(state.bodyMotion);
    for (const [name, angles] of Object.entries(still.angles)) bend(name, angles);
    const side = new Vector3(Math.cos(state.heading), 0, -Math.sin(state.heading));
    const root = girdle.point.clone().addScaledVector(side, state.sway + still.sway).setY(state.rise + state.bounceHeight - crouch.depth * coil)
      .add(leap.offset(absorbed));
    const orientation = new Quaternion().setFromAxisAngle(WORLD_UP, state.heading - hips.twist * swing * RADIANS)
      // the hip over the free foot drops
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, still.roll * RADIANS));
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
      const [bent, reached] = solve(posedSkeleton, thigh, shank, hip, foot.ankle, pole);
      const own = swung[i]!;
      const knee = damp(own.upper, bent.clone().sub(hip), frame, state.elapsed).multiplyScalar(lengthOf(thigh)).add(hip);
      const ankle = damp(own.lower, reached.sub(bent), frame, state.elapsed).multiplyScalar(lengthOf(shank)).add(knee);
      const ball = foot.ball.clone().sub(ankle).setLength(lengthOf(meta)).add(ankle);
      posedSkeleton[thigh] = lay(posedSkeleton[thigh]!, hip, knee);
      posedSkeleton[shank] = lay(posedSkeleton[shank]!, knee, ankle);
      posedSkeleton[meta] = lay(posedSkeleton[meta]!, ankle, ball);
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, ball, ball.clone().addScaledVector(foot.toward, lengthOf(toes)));
    });
    state.elapsed = 0;
    arms.hold(posedSkeleton, ahead);
    arms.turnPalms(posedSkeleton, ahead);
    // the toes go along with the balls of the feet, the fingers with the hands, closing on a ledge
    const holds = bones.arms.map(() => ({ hold: arms.gripShare, normal: WORLD_UP }));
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
    return computePose(segments, grip, root, orientation, posedSkeleton, new Set([...grasp.digits, ...arms.hands.digits]));
  };
}
