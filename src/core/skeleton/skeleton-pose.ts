/**
 * Poses the skeleton over the core: trunk, head and tail move with the gaits and the movement of the back, the legs hang
 * on it and reach for the paws.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import { groupOf } from '../../shared/skeleton/skeleton-definition';
import type { createAbsorber } from '../absorber';
import type { createSurface } from '../surface';
import { computeBackMotion, computeCurve, computeRunMotion, computeTail } from './back';
import type { createBodyMotion } from './body-motion';
import type { BodyFrame } from './body-frame';
import type { Girdle } from './body-path';
import { mountHeight, steepness } from './footwork';
import type { GaitState } from './gait-state';
import { addAngles, createGrasp } from './grasp';
import { createKneeClearance } from './knee-clearance';
import { createStandPosture } from './stand-posture';
import { createLimbSolver } from './living-limbs';
import { createBoneSwing, lay } from './limbs';
import { FLOOR, FORWARD, LATERAL } from './locomotion-axes';
import { NAMES, type Paw, type Rig } from './rig';
import { computePose, type JointAngles, type Segment, type SegmentPose } from './skeleton';
import { createSpineChain } from './spine-chain';
import { rearUp } from './rear-up';
import { HUNG, LIFTS } from './stand-up';
import { computeIdleTail, type createIdle } from './idle';
import { RADIANS, WORLD_UP } from '../math';

/** how far gripping toes turn into the surface, against their length along it */
const TOE_CURL = 0.7;
/** share of the back's rounding the hips take up, so the shoulders do not sink with it */
const HIP_SHARE = 0.9;
/** closest wrist or hock comes to its shoulder or hip, as a share of the two upper bones: a leg folded that far */
const FOLDED = 0.35;
/** how far the shoulders come up before a leap, in heights of the hips */
const REAR_RISE = 0.3;
/** how far behind the hip, as a share of the leg, a hind paw is fully pushed off, and how far the hock then stretches */
const PUSHED = 0.35;
const STRETCH = 0.4;
/** degrees the hock folds in mid swing of a gallop */
const HOCK_FOLD = 30;
/** of the trunk rearing up out of its rest line or dropping, the share the neck and head take out again */
const HEAD_RIGHTING = 0.5;
/** degrees a thigh turns ahead of and behind straight down */
const HIP_AHEAD = 75;
const HIP_BACK = 55;
/** that share below which a forepaw starts to lie down while climbing, and at which it lies flat */
const FOLDING = [0.7, 0.35] as const;

export interface SkeletonPoseOptions {
  world: RAPIER.World;
  animal: AnimalMotion;
  segments: readonly Segment[];
  /** whose joint ranges the legs are solved in */
  anatomy: readonly Segment[];
  /** what `segments` were built from */
  definition: SkeletonDefinition;
  rig: Rig;
  surface: ReturnType<typeof createSurface>;
  body: BodyFrame;
  state: GaitState;
  movement: ReturnType<typeof createBodyMotion>;
  paws: readonly Paw[];
  /** per paw, eased: how far its digits are closed, and the surface it lies on */
  grasps: readonly { hold: number; claws: number; normal: Vector3 }[];
  /** nose down of shoulders and hips against the line between them, radians */
  pitched: Readonly<{ front: number; rear: number }>;
  absorber: ReturnType<typeof createAbsorber>;
  /** how far it is gathered, 0..1 */
  coil: () => number;
  idle: ReturnType<typeof createIdle>;
}

export function createSkeletonPose(options: SkeletonPoseOptions) {
  const { world, animal, segments, anatomy, rig, surface, body, state, movement, paws, grasps, pitched, absorber, coil, idle } = options;
  const { pitch, restPose, height, chains, shoulders, hips } = rig;
  /** how steeply a line rises, degrees */
  const rise = (from: Vector3, to: Vector3): number => Math.asin(MathUtils.clamp((to.y - from.y) / (from.distanceTo(to) || 1), -1, 1)) / RADIANS;
  const restRise = rise(
    restPose[chains[2]!.upper]!.start, restPose[chains[0]!.upper]!.start,
  );
  const { forward, up, frame } = body;
  const basis = new Matrix4();
  const side = new Vector3();
  const absorbed = new Vector3();
  const orientation = new Quaternion().setFromAxisAngle(LATERAL, pitch);
  /** how much the back moves: 0 stiff, 1 as meant */
  let backMotion = 1;

  const hands = chains.map(({ meta, toes }, i) => ({
    side: NAMES[i]!.endsWith('Left') ? ('Left' as const) : ('Right' as const),
    isFront: rig.feet[i]!.isFront,
    meta,
    toes,
  }));
  const solve = createLimbSolver(anatomy);
  const clearKnee = createKneeClearance(surface);
  const posture = createStandPosture(segments, options.definition, animal.posture, animal.rearsTo);
  const isArm = new Set(chains.flatMap(({ blade, upper }, i) => (rig.feet[i]!.isFront ? [blade, upper] : [])));
  /** the arm and all that hangs on it */
  const inArm: boolean[] = [];
  segments.forEach(({ parent }, i) => (inArm[i] = isArm.has(i) || !!inArm[parent]));
  /** how far an upper arm swings for each meter the hind paw across from it is ahead of the other, radians */
  const ARM_SWING = 1.2;
  /** how much further the forearm comes forward than its upper arm on the way ahead: the elbow bends */
  const ELBOW_SWING = 0.8;
  /** running: how far the trunk leans ahead, and how far bent the elbows are then held, radians */
  const RUN_LEAN = 0.21;
  const RUN_ELBOW = 1.45;
  // what an elbow lacks to that, one carried bent already needs less
  const { upperArm = 0, forearm = 0 } = animal.posture ?? {};
  const runBend = Math.max(0, RUN_ELBOW - (forearm - upperArm) * RADIANS);
  /** how far each finger bone closes on the one before it, running */
  const FIST = 0.8;
  /** how much further the arms swing running than walking */
  const RUN_SWING = 0.7;
  const grasp = createGrasp(segments, hands, surface);
  const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));

  const neck = segments.filter((s) => s.definition.part === 'neck').map((s) => s.definition);
  const tailCount = segments.filter((s) => s.definition.part === 'tail').length;
  const chain = createSpineChain(segments, new Set(['neck', 'head', 'tail']), world, animal.spine);
  /** simulated since the last pose, and since it was put down, seconds */
  let elapsed = 0;
  let age = 0;

  /** where the two upper bones of each leg pointed last, in body space */
  const swung = NAMES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  const damp = createBoneSwing();
  /** the legs hang on the trunk and reach for the paws; `posed` are angles set from outside */
  const hockAxis = new Vector3();
  /**
   * The hock of a hind leg, on floors: it folds up behind as the leg swings through fast, and stretches as the paw is
   * left behind the hip, which is the push of a gallop and of a take-off alike.
   */
  const workHock = (stands: Vector3, paw: Paw, hip: Vector3, length: number): void => {
    const level = 1 - steepness(up);
    const behind = -hockAxis.subVectors(paw.point, hip).dot(forward);
    // taking off, the paw still down is what it leaps from: pushed off all the way
    const push = (body.isAirborne && !paw.isSwinging ? 1 : MathUtils.smoothstep(behind / length, 0, PUSHED)) * level;
    if (push > 0) {
      const line = hip.clone().sub(paw.point).normalize();
      const stretched = new Quaternion().setFromUnitVectors(stands.clone().normalize(), line);
      stands.applyQuaternion(new Quaternion().slerp(stretched, push * STRETCH));
    }
    if (!paw.isSwinging) return;
    const fast = body.isAirborne ? 0 : MathUtils.clamp(state.blend - 1, 0, 1) * level;
    // about the axis across the body: the hock goes back and up
    hockAxis.copy(LATERAL).applyQuaternion(frame);
    stands.applyAxisAngle(hockAxis, HOCK_FOLD * RADIANS * fast * Math.sin(Math.PI * MathUtils.clamp(paw.progress, 0, 1)) ** 2);
  };

  /** turns the thigh, from `hip` to `knee`, back into the swing of the hip against the `trunk`, the shank going with it */
  const turnWithinHip = (knee: Vector3, hock: Vector3, hip: Vector3, trunk: Vector3): void => {
    const across = new Vector3().crossVectors(up, trunk).normalize();
    // straight down from the trunk, leaning as it leans
    const down = up.clone().addScaledVector(trunk, -up.dot(trunk)).normalize().negate();
    const way = knee.clone().sub(hip);
    const turned = Math.atan2(way.dot(trunk), way.dot(down));
    const allowed = MathUtils.clamp(turned, -HIP_BACK * RADIANS, HIP_AHEAD * RADIANS);
    if (allowed === turned) return;
    // a turn about the axis across the body carries a thigh that hangs down back
    const turn = new Quaternion().setFromAxisAngle(across, turned - allowed);
    for (const point of [knee, hock]) point.sub(hip).applyQuaternion(turn).add(hip);
  };

  const pose = (posed: JointAngles = {}): SegmentPose[] => {
    // what is set for a chain holds for each of its segments
    const chosen = Object.fromEntries(
      segments.flatMap(({ definition: { name } }) => {
        const own = posed[name] ?? posed[groupOf(name)];
        return own && !isLeg.has(name) ? [[name, own]] : [];
      }),
    );
    const walkShare = Math.max(0, 1 - state.blend);
    const motion = computeBackMotion(animal, tailCount, state.cycle, (walkShare * movement.stir * backMotion) / (1 + Math.abs(movement.turning) / animal.back.turnCalm));
    const curve = computeCurve(animal.back, tailCount, movement.turning * backMotion);
    const run = computeRunMotion(animal, state.cycle, state.blend);
    const [front, rear] = body.girdles();
    const limit = animal.mover.spineBend * RADIANS;
    const hipPitch = MathUtils.clamp(pitched.rear, -limit, limit);
    const bend = MathUtils.clamp(pitched.front - hipPitch, -2 * limit, 2 * limit) / RADIANS / 2;
    // rounded while it gathers itself
    const gathered = coil() * animal.jump.crouchBend;
    const swayed = frame.clone()
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, hipPitch))
      .multiply(orientation)
      .multiply(new Quaternion().setFromAxisAngle(WORLD_UP, (motion.yaw + curve.yaw) * -RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, motion.roll * RADIANS))
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, (run.pitch * backMotion - gathered * HIP_SHARE) * RADIANS));
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(chosen)) moved[name] = { ...own };
    for (const [name, own] of Object.entries(motion.angles)) moved[name] = addAngles(moved[name], own);
    for (const [name, own] of Object.entries(computeTail(tailCount, movement.tail.swing, movement.tail.lift + coil() * animal.jump.tailLift + state.upright * animal.rearsTo))) moved[name] = addAngles(moved[name], own);
    for (const [name, own] of Object.entries(run.angles)) moved[name] = addAngles(moved[name], { bend: own.bend * backMotion });
    for (const [name, own] of Object.entries(computeIdleTail(animal.back, tailCount, age, 1 - movement.stir))) moved[name] = addAngles(moved[name], own);
    // the tail is the end of the spine: it carries the curve of the back on
    const flex = (run.angles.lowerBack.bend * backMotion + gathered) * animal.back.tail.follow;
    for (let i = 1; i <= animal.back.tail.followSegments; i++) moved[`tail${i}`] = addAngles(moved[`tail${i}`], { bend: flex });
    for (const [name, own] of Object.entries(curve.angles)) {
      // the neck shares its bend among its segments
      const names = name === 'neck' ? neck.map((s) => s.name) : [name];
      for (const each of names) moved[each] = addAngles(moved[each], { side: own.side / names.length });
    }
    // ducking the neck goes down, and the head stays level enough to look ahead
    for (const { name } of neck) moved[name] = addAngles(moved[name], { bend: (animal.duck.neck * state.duck) / neck.length });
    moved.skull = addAngles(moved.skull, { bend: (-animal.duck.neck * state.duck) / 2 });
    // the back bends from the hips to the shoulders
    for (const name of ['lowerBack', 'chest']) moved[name] = addAngles(moved[name], { bend });
    for (const [name, share] of [['lowerBack', 1], ['chest', 0.5]] as const) {
      moved[name] = addAngles(moved[name], { bend: gathered * share });
    }
    // standing it breathes and looks around: the neck lies level, so the head turns about its side
    // axis, which turns it to the right
    const still = idle.read(backMotion).angles;
    for (const name of ['chest', 'eyeLeft', 'eyeRight']) moved[name] = addAngles(moved[name], still[name]!);
    const look = still.skull!;
    for (const { name } of neck) moved[name] = addAngles(moved[name], { side: (still.neck1!.twist! * -2) / neck.length, bend: (still.neck1!.bend! * 2) / neck.length });
    moved.skull = addAngles(moved.skull, { side: -look.twist!, bend: look.bend! });
    // reared up the neck stands steep: what turned about its side axis now turns about its length
    for (const name of [...neck.map((each) => each.name), 'skull']) {
      const turned = moved[name]?.side ?? 0;
      moved[name] = addAngles(moved[name], { side: -turned * state.upright, twist: -turned * state.upright });
    }
    // the hips sit on their girdle, the trunk points at the shoulders over theirs
    const jointAt = (girdle: Girdle, mount: Vector3) =>
      new Vector3(mount.x, mountHeight(mount, girdle.up, height * state.carry, animal.mover), mount.z)
        .applyMatrix4(basis.makeBasis(side.crossVectors(girdle.up, girdle.forward), girdle.up, girdle.forward))
        .add(girdle.point);
    const hipGoal = jointAt(rear, hips);
    // up off its forepaws before a leap
    const shoulderGoal = jointAt(front, shoulders).addScaledVector(up, height * REAR_RISE * state.rear);
    rearUp(hipGoal, shoulderGoal, rear.up, forward, state.upright, animal.rearsTo, rig.rearLift + state.hop, rig.hipsAhead);
    // the head rights itself: it is not carried back with a trunk that rears up
    const righting = MathUtils.lerp(HEAD_RIGHTING, animal.posture ? 0 : 0.9, state.upright) * (rise(hipGoal, shoulderGoal) - restRise);
    for (const { name } of neck) moved[name] = addAngles(moved[name], { bend: righting / 2 / neck.length });
    moved.skull = addAngles(moved.skull, { bend: righting / 2 });
    const trial = computePose(segments, moved, new Vector3(), swayed);
    const middleOf = (pose: readonly SegmentPose[], i: number) => pose[chains[i]!.upper]!.start.clone().add(pose[chains[i + 1]!.upper]!.start).multiplyScalar(0.5);
    const hipNow = middleOf(trial, 2);
    const align = new Quaternion().setFromUnitVectors(middleOf(trial, 0).sub(hipNow).normalize(), shoulderGoal.sub(hipGoal).normalize());
    swayed.premultiply(align);
    // a dip as it gathers itself and lands, and the bounce of the gait
    const dip = height * (animal.jump.crouchDepth * coil() + animal.duck.depth * state.duck);
    absorber.offset(absorbed);
    const root = hipGoal.clone().sub(hipNow.applyQuaternion(align)).addScaledVector(up, (motion.rise + run.rise * movement.stir) - dip).add(absorbed);
    const posedSkeleton = computePose(segments, moved, root, swayed);
    // risen, it carries trunk and head as its standing shape has them
    const risen = MathUtils.smoothstep(state.upright, LIFTS, 1);
    const facing = new Quaternion().setFromAxisAngle(WORLD_UP, Math.atan2(forward.x, forward.z));
    // trunk and head turn as it rises; the arms only once the hands are off the ground
    posture.apply(posedSkeleton, state.upright, facing, (i) => !inArm[i] && !isLeg.has(segments[i]!.definition.name),
      // running it leans into its way, the head still looking level
      (i) => RUN_LEAN * state.running * (segments[i]!.parent < 0 ? 1 : segments[i]!.definition.name === 'skull' ? -1 : 0), true);
    // the line of the trunk, from the hips to the shoulders, which a hip's swing is measured against
    const trunkLine = middleOf(posedSkeleton, 0).sub(middleOf(posedSkeleton, 2)).normalize();
    // reared up, the hips open with the trunk: the swing is measured as with the body level
    trunkLine.lerp(forward, MathUtils.smoothstep(state.upright, 0, 0.3)).normalize();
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
      // climbing, a hand that would bring its wrist to the shoulder lies along the surface instead, its heel behind the
      // fingers: standing out as on a floor, the arm would whip around the shoulder
      const surfaceUp = grasps[NAMES.indexOf(paw.name)]!.normal;
      const behind = forward.clone().addScaledVector(surfaceUp, -forward.dot(surfaceUp)).normalize().multiplyScalar(-last);
      const stands = restOf(meta, restPose[meta]!.end).negate();
      if (!paw.isFront && !animal.mover.isSprawled) workHock(stands, paw, hip, first + second + last);
      // reared up, the foot stands as the posture has it
      const sole = animal.posture?.metatarsus;
      if (!paw.isFront && sole !== undefined && risen > 0) {
        const flat = forward.clone().multiplyScalar(-Math.cos(sole * RADIANS)).addScaledVector(up, -Math.sin(sole * RADIANS));
        stands.setLength(1).lerp(flat, risen);
      }
      // the hand of a hanging arm is in line with it, fingers below the wrist
      if (paw.isFront && state.upright > 0) {
        const hung = MathUtils.smoothstep(state.upright, LIFTS, HUNG);
        stands.setLength(1).lerp(hip.clone().sub(paw.point).normalize(), hung);
      }
      const folded = 1 - MathUtils.smoothstep(stands.clone().add(paw.point).distanceTo(hip) / (first + second), FOLDING[1], FOLDING[0]);
      const ankle = stands.lerp(behind, paw.isFront ? steepness(up) * folded : 0).setLength(last).add(paw.point);
      // standing on two legs the knee is straight, short of the point where it would snap
      const reach = (first + second) * (paw.isFront ? 0.99 : MathUtils.lerp(0.99, 0.994, risen));
      const near = (first + second) * FOLDED;
      const far = ankle.distanceTo(hip);
      if (far > reach || far < near) {
        ankle.sub(hip).setLength(MathUtils.clamp(far, near, reach)).add(hip);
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
      const [bent, reached] = solve(posedSkeleton, upper, lower, hip, ankle, pole);
      clearKnee(hip, bent, reached, segments[lower]!.definition.thickness[0]);
      // on floors and in the air a hind leg turns at the hip as far as a hip goes
      if (!paw.isFront && !animal.mover.isSprawled && up.y >= FLOOR) turnWithinHip(bent, reached, hip, trunkLine);
      const own = swung[NAMES.indexOf(paw.name)]!;
      const knee = damp(own.upper, bent.clone().sub(hip), frame, elapsed).multiplyScalar(first).add(hip);
      const hock = damp(own.lower, reached.sub(bent), frame, elapsed).multiplyScalar(second).add(knee);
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
      // a hand off the ground hangs
      if (paw.isFront) along.addScaledVector(up, -2 * state.upright).normalize();
      along.addScaledVector(normal, -TOE_CURL * claws).normalize();
      const tip = along.multiplyScalar(segments[toes]!.definition.length).add(foot!);
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, foot!, tip);
    });
    const shaped = computePose(segments, grasp.gripAngles(posed, grasps, animal.walk.grip), root, swayed, posedSkeleton, grasp.digits);
    grasp.layOn(shaped, grasps, elapsed);
    // and its arms hang, swinging against its legs
    const swingOf = (i: number): number => {
      const chain = chains.findIndex(({ upper, lower }) => upper === i || lower === i);
      if (chain < 0 || !rig.feet[chain]!.isFront) return 0;
      const [across, same] = [paws[chain === 0 ? 3 : 2]!.point, paws[chain === 0 ? 2 : 3]!.point];
      // an arm answers to how far the legs are apart, which changes more calmly than where one foot is
      const swing = (-ARM_SWING / 2) * (1 + RUN_SWING * state.running) * across.clone().sub(same).dot(forward);
      // running, the elbows are held bent
      return chains[chain]!.upper === i ? swing : ELBOW_SWING * Math.min(0, swing) - runBend * state.running;
    };
    posture.apply(shaped, risen, facing, (i) => inArm[i]!, swingOf, false, FIST * state.running);
    const result = chain.update(shaped, elapsed, up);
    elapsed = 0;
    return result;
  };

  return {
    pose,
    /** simulated time since the last pose */
    advance(dt: number): void {
      elapsed += dt;
      age += dt;
    },
    setBackMotion: (amount: number): void => {
      backMotion = amount;
    },
  };
}
