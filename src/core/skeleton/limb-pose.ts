/**
 * What arms and legs are laid with alike: a target for hand or foot, solved within the joint ranges from the shoulder or
 * hip. Where the target comes from is its source (`arm-pose.ts`, `leg-pose.ts`).
 */
import { MathUtils, Vector3 } from 'three';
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
import { NAMES, type Paw, type Rig } from './rig';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** how far gripping toes turn into the surface, against their length along it */
const TOE_CURL = 0.7;
/** closest wrist or hock comes to its shoulder or hip, as a share of the two upper bones: a leg folded that far */
const FOLDED = 0.35;

export interface LimbOptions {
  animal: AnimalMotion;
  segments: readonly Segment[];
  /** whose joint ranges the limbs are solved in */
  anatomy: readonly Segment[];
  rig: Rig;
  surface: ReturnType<typeof createSurface>;
  body: BodyFrame;
  state: GaitState;
  /** per paw, eased: how far its digits are closed, and the surface it lies on */
  grasps: readonly { hold: number; claws: number; normal: Vector3 }[];
}

/** where one hand or foot is to be in a tick */
export interface LimbTarget {
  /** the toe joint */
  place: Vector3;
  /** wrist or hock, which gives the hand or foot its lie; brought within reach before solving */
  wrist: Vector3;
  /** furthest the limb stretches, share of its two upper bones */
  reach: number;
  /** the side of the elbow or knee, for the wrist within reach */
  pole: (wrist: Vector3) => Vector3;
  /** turns solved elbow or knee and wrist back into what the joint at the mount gives */
  trim?: (middle: Vector3, end: Vector3) => void;
  /** turns the front of the foot about the wrist, radians */
  turn?: { axis: Vector3; angle: number };
  /** the wrist comes from a bend the limb has, not from a moving paw: met as it is */
  isExact?: boolean;
  /** which way the digits point, unit length */
  digits: Vector3;
}

/** what a hand or foot on a surface has, whichever it is */
export function createGroundContact({ animal, rig, body, state, grasps }: LimbOptions) {
  const { forward, up, frame } = body;
  return {
    /** from the toe joint to wrist or hock as at rest, turned with the body */
    stands(paw: Paw): Vector3 {
      const { meta } = paw.chain;
      return rig.restPose[meta]!.end.clone().sub(rig.restPose[meta]!.start).applyQuaternion(frame).negate();
    },
    /** which way the knee or elbow of a sprawled leg points: out to its side */
    outward(paw: Paw, lateral: Vector3): Vector3 {
      return lateral.clone().multiplyScalar(paw.name.endsWith('Left') ? 1 : -1).addScaledVector(up, 0.8);
    },
    /**
     * The side the knee or elbow keeps as at rest, however far the leg spreads: elbows point back and knees ahead, in
     * the plane along the body.
     */
    pole(paw: Paw, hip: Vector3, wrist: Vector3): Vector3 {
      const lateral = LATERAL.clone().applyQuaternion(frame);
      const outward = this.outward(paw, lateral);
      return animal.mover.isSprawled
        ? outward
        : lateral.cross(wrist.clone().sub(hip)).multiplyScalar(paw.isFront ? 1 : -1).normalize()
          .lerp(outward.normalize(), animal.mover.climbSprawl * steepness(up));
    },
    /** toes lie flat on the surface, pointing ahead */
    ahead(paw: Paw): Vector3 {
      const { normal } = grasps[NAMES.indexOf(paw.name)]!;
      const along = forward.clone();
      along.addScaledVector(normal, -along.dot(normal));
      if (along.lengthSq() < 1e-6) along.copy(up);
      return along.normalize();
    },
    /** toes turned out by its style, on floors */
    turnOut(paw: Paw, along: Vector3): void {
      const { normal } = grasps[NAMES.indexOf(paw.name)]!;
      if (up.y >= FLOOR) along.applyAxisAngle(normal, (paw.name.endsWith('Left') ? 1 : -1) * state.style.steps.toeOut * RADIANS);
    },
    /** gripping, the toes curl into the surface */
    curl(paw: Paw, along: Vector3): Vector3 {
      const { claws, normal } = grasps[NAMES.indexOf(paw.name)]!;
      return along.addScaledVector(normal, -TOE_CURL * claws).normalize();
    },
  };
}

export function createLimbLayer({ segments, anatomy, surface, body }: LimbOptions) {
  const { frame } = body;
  const solve = createLimbSolver(anatomy);
  const clearKnee = createKneeClearance(surface);
  /** where the two upper bones of each limb pointed last, in body space */
  const swung = NAMES.map(() => ({ upper: new Vector3(), lower: new Vector3() }));
  const damp = createBoneSwing();

  /** takes over where the limb of `paw` points from a pose laid otherwise, so that it goes on from there */
  const remember = (posed: readonly SegmentPose[], paw: Paw): void => {
    const own = swung[NAMES.indexOf(paw.name)]!;
    const back = frame.clone().invert();
    for (const [held, bone] of [[own.upper, paw.chain.upper], [own.lower, paw.chain.lower]] as const) {
      held.subVectors(posed[bone]!.end, posed[bone]!.start).normalize().applyQuaternion(back);
    }
  };

  /** lays the limb of `paw` from `hip` to its target */
  const layLimb = (posed: SegmentPose[], paw: Paw, hip: Vector3, target: LimbTarget, elapsed: number): void => {
    const { upper, lower, meta, toes } = paw.chain;
    const [first, second, last] = [upper, lower, meta].map((bone) => segments[bone]!.definition.length) as [number, number, number];
    const wrist = target.wrist;
    const reach = (first + second) * target.reach;
    const near = (first + second) * FOLDED;
    const far = wrist.distanceTo(hip);
    if (far > reach || far < near) {
      wrist.sub(hip).setLength(MathUtils.clamp(far, near, reach)).add(hip);
      wrist.sub(target.place).setLength(last).add(target.place);
    }
    const [bent, reached] = solve(posed, upper, lower, hip, wrist, target.pole(wrist), target.isExact);
    clearKnee(hip, bent, reached, segments[lower]!.definition.thickness[0]);
    target.trim?.(bent, reached);
    const own = swung[NAMES.indexOf(paw.name)]!;
    const knee = damp(own.upper, bent.clone().sub(hip), frame, elapsed).multiplyScalar(first).add(hip);
    const hock = damp(own.lower, reached.sub(bent), frame, elapsed).multiplyScalar(second).add(knee);
    const foot = target.place.clone().sub(hock).setLength(last).add(hock);
    if (target.turn) foot.sub(hock).applyAxisAngle(target.turn.axis, target.turn.angle).add(hock);
    posed[upper] = lay(posed[upper]!, hip, knee);
    posed[lower] = lay(posed[lower]!, knee, hock);
    posed[meta] = lay(posed[meta]!, hock, foot);
    const tip = target.digits.multiplyScalar(segments[toes]!.definition.length).add(foot);
    posed[toes] = lay(posed[toes]!, foot, tip);
  };

  return { lay: layLimb, remember };
}
