/**
 * The hind legs hang on the trunk and reach for the paws: hock, knee and hip within what they can do, the toes lying on
 * the surface. The arms: `arm-pose.ts`.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { RADIANS } from '../math';
import { steepness } from './footwork';
import { createGroundContact, createLimbLayer, type LimbOptions, type LimbTarget } from './limb-pose';
import { FLOOR, LATERAL } from './locomotion-axes';
import { armsFreed } from './reared';
import { NAMES, type Paw } from './rig';
import type { SegmentPose } from '../../shared/skeleton/segment-types';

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

interface LegPoseOptions extends LimbOptions {
  paws: readonly Paw[];
}

export function createLegPose(options: LegPoseOptions) {
  const { animal, segments, body, state, paws } = options;
  const { forward, up, frame } = body;
  const ground = createGroundContact(options);
  const { lay: layLimb } = createLimbLayer(options);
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

  /** the ground as a source: the foot of a planted or swinging hind paw */
  const footOnGround = (paw: Paw, hip: Vector3, trunkLine: Vector3): LimbTarget => {
    const risen = armsFreed(state.upright);
    const [first, second, last] = [paw.chain.upper, paw.chain.lower, paw.chain.meta].map((bone) => segments[bone]!.definition.length) as [number, number, number];
    // the hock stands over the toes as at rest, unless the leg cannot reach that far
    const stands = ground.stands(paw);
    if (!animal.mover.isSprawled) workHock(stands, paw, hip, first + second + last);
    // reared up, the foot stands as the posture has it
    const sole = animal.posture?.metatarsus;
    if (sole !== undefined && risen > 0) {
      const flat = forward.clone().multiplyScalar(-Math.cos(sole * RADIANS)).addScaledVector(up, -Math.sin(sole * RADIANS));
      stands.setLength(1).lerp(flat, risen);
    }
    const roll = risen > 0 ? rollFoot(paw, hip, risen) : undefined;
    /** about this, a positive turn takes what points back upward */
    const rollAxis = new Vector3().crossVectors(up, forward).normalize();
    if (roll) stands.applyAxisAngle(rollAxis, roll.heel);
    const digits = ground.ahead(paw);
    // planted on two legs, a foot stays as it came down while the body turns over it
    if (risen > 0) {
      const own = pointed[NAMES.indexOf(paw.name)]!;
      if (paw.isSwinging || own.lengthSq() === 0) own.copy(digits);
      else digits.lerp(own, risen).normalize();
    }
    ground.turnOut(paw, digits);
    if (roll) digits.applyAxisAngle(rollAxis, -roll.toes);
    return {
      place: paw.point,
      wrist: stands.setLength(last).add(paw.point),
      // standing on two legs the knee is straight, short of the point where it would snap
      reach: MathUtils.lerp(0.99, 0.994, risen),
      pole: (within) => ground.pole(paw, hip, within),
      // on floors and in the air a hind leg turns at the hip as far as a hip goes
      trim: (knee, hock) => {
        if (!animal.mover.isSprawled && up.y >= FLOOR) turnWithinHip(knee, hock, hip, trunkLine);
      },
      // on its heel: the front of the foot turns up about it
      turn: roll && { axis: rollAxis, angle: -roll.toes },
      digits: ground.curl(paw, digits),
    };
  };

  /** lays the hind legs of `posed`; `trunkLine` is what a hip's swing is measured against */
  return (posed: SegmentPose[], trunkLine: Vector3, elapsed: number): void => {
    for (const paw of paws) {
      if (paw.isFront) continue;
      const hip = posed[paw.chain.upper]!.start;
      layLimb(posed, paw, hip, footOnGround(paw, hip, trunkLine), elapsed);
    }
  };
}
