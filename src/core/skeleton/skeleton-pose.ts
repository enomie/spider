/**
 * Poses the skeleton over the core: trunk, head and tail move with the gaits and the movement of the back, arms and legs
 * hang on it and reach for the paws.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import type { createAbsorber } from '../absorber';
import type { createSurface } from '../surface';
import type { createBodyMotion } from './body-motion';
import type { BodyFrame } from './body-frame';
import type { Girdle } from './body-path';
import { mountHeight } from './footwork';
import type { GaitState } from './gait-state';
import { addAngles, createGrasp } from './grasp';
import { createStandPosture } from './stand-posture';
import { createTwoLegs } from './two-legs';
import { createFreeArms } from './arm-free';
import { styleSway, styleWave } from './style-pose';
import { createTrunkAngles } from './trunk-angles';
import { createArmPose } from './arm-pose';
import { createCarry } from './carry';
import { createDraw } from './draw';
import type { Holdable } from '../../shared/holdable';
import { createGripPose, gripFrame, placeInHand, type HeldPlace, type Holding } from './grip-pose';
import { createLegPose } from './leg-pose';
import { NAMES, type Paw, type Rig } from './rig';
import { computePose } from './skeleton';
import { createSpineChain } from './spine-chain';
import { rearUp } from './rear-up';
import { trunkTurned } from './reared';
import { type createIdle } from './idle';
import { RADIANS, WORLD_UP } from '../math';
import type { JointAngles, Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** how far the shoulders come up before a leap, in heights of the hips */
const REAR_RISE = 0.3;
/** how the digits lie on the side of a crate */
const CRATE_HAND = { wrist: [0, 0, 0], fingers: [0, 1, 0], palm: [0, 0, 1], curl: { fingers: 25, index: 25, thumb: 10 } } as const;

/** of the trunk rearing up out of its rest line or dropping, the share the neck and head take out again */
const HEAD_RIGHTING = 0.5;

interface SkeletonPoseOptions {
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
  const { forward, up } = body;
  const basis = new Matrix4();
  const side = new Vector3();
  const absorbed = new Vector3();
  /** how much the back moves: 0 stiff, 1 as meant */
  let backMotion = 1;

  const hands = chains.map(({ meta, toes }, i) => ({
    side: NAMES[i]!.endsWith('Left') ? ('Left' as const) : ('Right' as const),
    isFront: rig.feet[i]!.isFront,
    meta,
    toes,
  }));
  const posture = createStandPosture(segments, options.definition, animal.posture, animal.rearsTo);
  const twoLegs = createTwoLegs(animal, rig);
  const freeArms = createFreeArms(animal, segments, rig, posture);
  const grasp = createGrasp(segments, hands, surface);
  const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));

  const neck = segments.filter((s) => s.definition.part === 'neck').map((s) => s.definition);
  const trunkAngles = createTrunkAngles({ animal, segments, body, state, movement, pitched, coil, idle, pitch });
  const limbs = { animal, segments, anatomy, rig, surface, body, state, grasps };
  const arms = createArmPose(limbs);
  const layLegs = createLegPose({ ...limbs, paws });
  const chain = createSpineChain(segments, new Set(['neck', 'head', 'tail']), world, animal.spine);
  const grips = createGripPose(anatomy);
  const carry = createCarry(anatomy);
  let holding: Holding | null = null;
  let held: HeldPlace | null = null;
  const draw = createDraw(anatomy);
  let lastPose: readonly SegmentPose[] | null = null;
  /** the last that was held, which it still aims while it is put away */
  let lastHolding: Holding | null = null;
  /** simulated since the last pose, and since it was put down, seconds */
  let elapsed = 0;
  let age = 0;

  const pose = (posed: JointAngles = {}): SegmentPose[] => {
    const { moved, swayed, motion, run } = trunkAngles(posed, backMotion, age);
    const [front, rear] = body.girdles();
    // the hips sit on their girdle, the trunk points at the shoulders over theirs
    const jointAt = (girdle: Girdle, mount: Vector3) =>
      new Vector3(mount.x, mountHeight(mount, girdle.up, height * state.carry, animal.mover), mount.z)
        .applyMatrix4(basis.makeBasis(side.crossVectors(girdle.up, girdle.forward), girdle.up, girdle.forward))
        .add(girdle.point);
    const hipGoal = jointAt(rear, hips);
    // up off its forepaws before a leap
    const shoulderGoal = jointAt(front, shoulders).addScaledVector(up, height * REAR_RISE * state.rear);
    rearUp(hipGoal, shoulderGoal, rear.up, forward, state.upright, animal.rearsTo, rig.rearLift + state.hop - state.sink, rig.hipsAhead);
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
    const root = hipGoal.clone().sub(hipNow.applyQuaternion(align)).addScaledVector(up, (motion.rise + run.rise * movement.stir) - dip - carry.squat - draw.squat).add(absorbed);
    // the weight of a style goes from side to side, and its hips drop
    root.addScaledVector(side.crossVectors(up, forward).normalize(), styleSway(state, 'weightShift') + twoLegs.sway(state)).addScaledVector(up, -styleSway(state, 'hipDip'));
    const posedSkeleton = computePose(segments, moved, root, swayed);
    // risen, it carries trunk and head as its standing shape has them
    const facing = new Quaternion().setFromAxisAngle(WORLD_UP, Math.atan2(forward.x, forward.z));
    // trunk and head turn as it rises; the arms are laid apart
    posture.apply(posedSkeleton,
      // the trunk carries the shoulders: it turns no sooner than they rise; neck and head turn all the way along
      (i) => (segments[i]!.definition.part === 'trunk' ? trunkTurned(state.upright) : state.upright), facing, (i) => !freeArms.isInArm(i) && !isLeg.has(segments[i]!.definition.name),
      // running it leans into its way
      (i) => twoLegs.lean(segments[i]!.parent < 0, segments[i]!.definition.name === 'skull', state.running) + (segments[i]!.parent < 0 ? styleWave(state, 'lean') : 0), true);
    // held only standing risen; the aim turns trunk and head, and places what is held by the eye
    // risen, a leap needs no hand: what is held stays in it through the air
    const isFree = carry.phase === 'idle' && state.upright === 1;
    if (!isFree) draw.reset();
    lastHolding = holding ?? (lastHolding && { ...lastHolding, isAiming: false });
    const inHand = draw.isInHand && lastHolding ? { ...(holding ?? lastHolding), holdable: draw.item as Holdable } : null;
    const aimed = grips.apply(posedSkeleton, inHand, facing, elapsed);
    // a crate: the back bends over it, the hips give way, the hands go to its sides
    const forepaws = paws.filter((paw) => paw.isFront);
    const hind = paws.filter((paw) => !paw.isFront);
    const stand = hind[0]!.point.clone().add(hind[1]!.point).multiplyScalar(0.5);
    const loose = () => {
      const at = (name: string) => {
        const { start, orientation } = posedSkeleton[forepaws.find((paw) => paw.name === name)!.chain.meta]!;
        return { wrist: start.clone(), turn: orientation.clone() };
      };
      return { right: at('frontRight'), left: at('frontLeft') };
    };
    // a way of the hand sets out from where it was last drawn
    const from = () => {
      const now = loose();
      const at = (name: string, hand: { wrist: Vector3; turn: Quaternion }) => {
        const drawnHand = lastPose?.[forepaws.find((paw) => paw.name === name)!.chain.meta];
        return draw.phase === 'release' || !drawnHand ? hand : { wrist: drawnHand.start.clone(), turn: drawnHand.orientation.clone() };
      };
      return { right: at('frontRight', now.right), left: at('frontLeft', now.left) };
    };
    const onWay = isFree ? draw.apply(posedSkeleton, facing, holding?.holdable ?? null, from, aimed, lastPose, elapsed) : null;
    if (state.upright !== 1 || body.isAirborne) carry.drop();
    const onCrate = carry.apply(posedSkeleton, Math.atan2(forward.x, forward.z), stand, loose, (spot) => surface.groundBelow(spot, 0.5, 1.5), elapsed);
    // the line of the trunk, from the hips to the shoulders, which a hip's swing is measured against
    const trunkLine = middleOf(posedSkeleton, 0).sub(middleOf(posedSkeleton, 2)).normalize();
    // reared up, the hips open with the trunk: the swing is measured as with the body level
    trunkLine.lerp(forward, MathUtils.smoothstep(state.upright, 0, 0.3)).normalize();
    arms.onGround(posedSkeleton, paws, elapsed);
    layLegs(posedSkeleton, trunkLine, elapsed);
    const shaped = computePose(segments, grasp.gripAngles(posed, grasps, animal.walk.grip), root, swayed, posedSkeleton, grasp.digits);
    grasp.layOn(shaped, grasps, elapsed);
    // with the forepaws off the ground the arms are free, standing, striding, gathering and in the air alike
    arms.free(shaped, freeArms.shape(shaped, state, coil(), facing, elapsed), paws, state.upright === 1, elapsed);
    const isOut = draw.phase === 'out' && aimed !== null;
    const hold = isOut ? draw.item!.grips : null;
    paws.forEach((paw) => {
      if (!paw.isFront) return;
      const hand = paw.name === 'frontRight' ? 'main' : 'support';
      const pole = () => (inHand && aimed ? grips.elbowSide(hand, facing) : new Vector3(hand === 'main' ? -1 : 1, -0.6, -0.5).applyQuaternion(facing));
      const way = onWay?.[hand === 'main' ? 'right' : 'left'];
      if (way) {
        arms.grip(shaped, paw, draw.item!.grips[hand]!, { ...way, pole: hand === 'main' ? draw.elbow.clone().applyQuaternion(facing) : pole() }, true);
        return;
      }
      const grip = hold?.[hand];
      if (!grip) return;
      const away = hand === 'support' ? grips.handAway(aimed!) : null;
      arms.grip(shaped, paw, grip, { ...(away ?? gripFrame(grip, aimed!.position, aimed!.turn)), pole: pole() });
    });
    if (onCrate) {
      for (const paw of forepaws) {
        const hand = paw.name === 'frontRight' ? 'right' : 'left';
        const out = new Vector3(hand === 'right' ? -1 : 1, -0.6, -0.5).applyQuaternion(facing);
        arms.grip(shaped, paw, CRATE_HAND, { ...onCrate[hand], pole: out });
      }
    }
    arms.settle(shaped, paws, elapsed);
    const result = chain.update(shaped, elapsed, up);
    lastPose = result;
    // it lies in the hand that has it, on the way there as well
    const main = paws.find((paw) => paw.name === 'frontRight')!.chain.meta;
    held = draw.isInHand ? draw.place(result, { ...placeInHand(draw.item!.grips.main, result[main]!), reloads: aimed?.reloads, magazine: aimed?.magazine }, elapsed) : null;
    elapsed = 0;
    return result;
  };

  return {
    pose,
    /** what is picked up, carried and put down */
    carry,
    /** what is held and aimed at, or null */
    hold: (next: Holding | null): void => {
      holding = next;
    },
    /** drawing, stowing and taking up weapons */
    draw: {
      take: draw.take,
      reset: draw.reset,
      keep: draw.keep,
      get phase() {
        return draw.phase;
      },
      get item() {
        return draw.item;
      },
      get mounted() {
        return draw.mounted;
      },
    },
    /** where what is held lies in the last pose */
    get held() {
      return held;
    },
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
