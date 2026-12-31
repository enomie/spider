/**
 * The legs hang on the trunk and reach for the paws: hock, knee or elbow and hip within what they can do, the toes lying
 * on the surface or, reared up, the hand hanging.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import { RADIANS } from '../math';
import type { createSurface } from '../surface';
import type { BodyFrame } from './body-frame';
import { steepness } from './footwork';
import type { GaitState } from './gait-state';
import { createKneeClearance } from './knee-clearance';
import { createBoneSwing, lay } from './limbs';
import { createLimbSolver } from './living-limbs';
import { FLOOR, LATERAL } from './locomotion-axes';
import { armsFreed, armsHung } from './reared';
import { NAMES, type Paw, type Rig } from './rig';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** how far gripping toes turn into the surface, against their length along it */
const TOE_CURL = 0.7;
/** closest wrist or hock comes to its shoulder or hip, as a share of the two upper bones: a leg folded that far */
const FOLDED = 0.35;
/** how far behind the hip, as a share of the leg, a hind paw is fully pushed off, and how far the hock then stretches */
const PUSHED = 0.35;
const STRETCH = 0.4;
/** degrees the hock folds in mid swing of a gallop */
const HOCK_FOLD = 30;
/** degrees a thigh turns ahead of and behind straight down */
const HIP_AHEAD = 75;
const HIP_BACK = 55;
/** on two legs a foot comes down on its heel, toes this far up, and leaves over its toes, heel this far up, radians */
const STRIKE = 0.35;
const PUSH = 0.65;
/** that share below which a forepaw starts to lie down while climbing, and at which it lies flat */
const FOLDING = [0.7, 0.35] as const;

interface LegPoseOptions {
  animal: AnimalMotion;
  segments: readonly Segment[];
  /** whose joint ranges the legs are solved in */
  anatomy: readonly Segment[];
  rig: Rig;
  surface: ReturnType<typeof createSurface>;
  body: BodyFrame;
  state: GaitState;
  paws: readonly Paw[];
  /** per paw, eased: how far its digits are closed, and the surface it lies on */
  grasps: readonly { hold: number; claws: number; normal: Vector3 }[];
}

export function createLegPose({ animal, segments, anatomy, rig, surface, body, state, paws, grasps }: LegPoseOptions) {
  const { restPose } = rig;
  const { forward, up, frame } = body;
  const solve = createLimbSolver(anatomy);
  const clearKnee = createKneeClearance(surface);
  /** where the two upper bones of each leg pointed last, in body space */
  const swung = NAMES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  const damp = createBoneSwing();
  /** of each foot, as it was last on the ground: toes up and heel up, radians */
  const rolled = NAMES.map(() => ({ toes: 0, heel: 0 }));
  /** which way the toes of each foot point, kept while it is planted on two legs */
  const pointed = NAMES.map(() => new Vector3());
  /**
   * How a foot under one on two legs rolls: down on the heel ahead of the hips, flat under them, off over the toes
   * behind; swinging, it lets go of the one and gets ready for the other.
   */
  const rollFoot = (paw: Paw, hip: Vector3, risen: number): { toes: number; heel: number } => {
    const own = rolled[NAMES.indexOf(paw.name)]!;
    const much = risen * state.striding;
    // running it comes down on the ball of the foot, no heel first
    const strike = STRIKE * much * (1 - state.running);
    if (!paw.isSwinging) {
      const ahead = new Vector3().subVectors(paw.point, hip).dot(forward) / Math.max(1e-3, state.reachOver / 2);
      own.toes = strike * MathUtils.smoothstep(ahead, 0.3, 1);
      own.heel = PUSH * much * MathUtils.smoothstep(-ahead, 0, 0.9);
      return own;
    }
    const t = MathUtils.clamp(paw.progress, 0, 1);
    return {
      toes: MathUtils.lerp(own.toes, strike, MathUtils.smoothstep(t, 0.4, 0.95)),
      heel: own.heel * (1 - MathUtils.smoothstep(t, 0, 0.5)),
    };
  };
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

  /** lays the legs of `posedSkeleton`; `trunkLine` is what a hip's swing is measured against */
  return (posedSkeleton: SegmentPose[], trunkLine: Vector3, elapsed: number): void => {
    const risen = armsFreed(state.upright);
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
      const roll = !paw.isFront && risen > 0 ? rollFoot(paw, hip, risen) : undefined;
      /** about this, a positive turn takes what points back upward */
      const rollAxis = new Vector3().crossVectors(up, forward).normalize();
      if (roll) stands.applyAxisAngle(rollAxis, roll.heel);
      // the hand of a hanging arm is in line with it, fingers below the wrist
      if (paw.isFront && state.upright > 0) {
        const hung = armsHung(state.upright);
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
      // on its heel: the front of the foot turns up about it
      if (roll) foot.sub(hock).applyAxisAngle(rollAxis, -roll.toes).add(hock);
      posedSkeleton[upper] = lay(posedSkeleton[upper]!, hip, knee);
      posedSkeleton[lower] = lay(posedSkeleton[lower]!, knee, hock);
      posedSkeleton[meta] = lay(posedSkeleton[meta]!, hock, foot);
      // toes lie flat on the surface, pointing ahead; gripping, they curl into it
      const { claws, normal } = grasps[NAMES.indexOf(paw.name)]!;
      const along = forward.clone();
      along.addScaledVector(normal, -along.dot(normal));
      if (along.lengthSq() < 1e-6) along.copy(up);
      along.normalize();
      // planted on two legs, a foot stays as it came down while the body turns over it
      if (!paw.isFront && risen > 0) {
        const own = pointed[NAMES.indexOf(paw.name)]!;
        if (paw.isSwinging || own.lengthSq() === 0) own.copy(along);
        else along.lerp(own, risen).normalize();
      }
      // toes turned out by its style, on floors
      if (up.y >= FLOOR) along.applyAxisAngle(normal, (paw.name.endsWith('Left') ? 1 : -1) * state.style.steps.toeOut * RADIANS);
      // a hand off the ground hangs
      if (paw.isFront) along.addScaledVector(up, -2 * state.upright).normalize();
      if (roll) along.applyAxisAngle(rollAxis, -roll.toes);
      along.addScaledVector(normal, -TOE_CURL * claws).normalize();
      const tip = along.multiplyScalar(segments[toes]!.definition.length).add(foot!);
      posedSkeleton[toes] = lay(posedSkeleton[toes]!, foot!, tip);
    });
  };
}
