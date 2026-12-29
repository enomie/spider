/**
 * Getting up, one rule for every body, by nothing but the muscles of its joints in the physics world. It works from the
 * first tick a body is limp. Every tick: can the movement take over from where it is? If not, one question decides:
 * does the belly point toward the ground? Then no more rolling: hands and feet go down and the rest goes slack, and if
 * that does not bring it up, it pushes itself up. If not, it turns over. The same sequences of muscle aims for all: an
 * aim is only an end or the middle of a joint's own range. Design: `docs/GETTING_UP.md`.
 */
import { MathUtils, Quaternion, Vector2, Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { Limb, LimbBody } from './limb';
import { measureTurn, type RagdollPose } from './ragdoll';

export interface Muscles {
  drive(angles: ReadonlyMap<number, readonly number[]>, strength: number, damping: number): void;
  pose(): RagdollPose[];
}

export interface GetUpOptions {
  body: LimbBody;
  muscles: Muscles;
  /** the segments as the movement stands, anywhere: how the trunk lies to the up, its height and the joint angles are read */
  standing: readonly RagdollPose[];
  /** height of the ground under a point, looked for this far above and below it; null without ground */
  groundBelow: (point: Vector3, depth: number) => number | null;
}

/**
 * The sequences, found by a search over the bodies (see the doc): to turn over from the back, then to push up from the
 * belly. Each pose is 15 digits, 0 the
 * low end of a range, 1 its middle, 2 its high end: for left front, left hind, right front and right hind limbs each
 * the bend and side of the first joint and the bend of the others, then bend, twist and side of spine, neck and tail.
 * `strength` is body weights times the longest limb, per radian.
 */
const TURNING: readonly { strength: number; poses: string }[] = [
  { strength: 20, poses: '202212202211021 222222212010102 200011222122011 011022122220121' },
  { strength: 3, poses: '021201111000211 122120222222020 222121002002202 110120221001002' },
  { strength: 20, poses: '111222001001110 201121001020212 201220000200110 202000011202201' },
  { strength: 3, poses: '102011002111210 222022100012211 102210001202021 022000001222221' },
  { strength: 8, poses: '212001020011022 222202122000000 120002012122110 022021001000111' },
  { strength: 20, poses: '220200020022012 101100222122111 020000112120101 022221010021200' },
  { strength: 3, poses: '121011212010210 222020120010001 202210002002121 022000201122101' },
  { strength: 3, poses: '102011002111210 222222100022211 102220001200021 022100001122221' },
];
/** to push up from the belly, after hands and feet are down */
const RISING: readonly { strength: number; poses: string }[] = [
  { strength: 8, poses: '220102022011222 202102211020021 202120010100120 121111222102102' },
  { strength: 3, poses: '212220222012201 112212121122202 220121202020212 021221001022000' },
  { strength: 8, poses: '200210221212012 202122012211221 120001221220000 102011101010110' },
];
/** body weights times the longest limb, per radian: putting hands and feet down */
const PLACE = 1;
const DAMPING = 0.1;
/** how near the trunk is to the way it stands (cosine) for the movement to take over */
const CARRIED = 0.8;
/** how high over the ground the trunk may be then, in standing heights: higher it is still in the air */
const AIRBORNE = 1.5;
/** what counts as getting further, seconds without it that end a pose, and the most one takes */
const [PROGRESS, STALLED, LONGEST] = [0.02, 0.25, 1.2];

/** how near the ground the end of a limb touches it, share of the longest limb */
const CONTACT = 0.12;

const UP = new Vector3(0, 1, 0);

/** whether `point`, seen from above, is inside what `corners` span or `margin` from it */
function isWithin(point: Vector3, corners: readonly Vector3[], margin: number): boolean {
  const at = new Vector2(point.x, point.z);
  const flat = corners.map(({ x, z }) => new Vector2(x, z));
  const cross = (a: Vector2, b: Vector2): number => (b.x - a.x) * (at.y - a.y) - (b.y - a.y) * (at.x - a.x);
  return flat.some((a, i) =>
    flat.slice(i).some((b, j) => {
      const along = b.clone().sub(a);
      const share = MathUtils.clamp(at.clone().sub(a).dot(along) / (along.lengthSq() || 1), 0, 1);
      if (at.distanceTo(along.multiplyScalar(share).add(a)) <= margin) return true;
      return flat.slice(i + j + 1).some((c) => {
        const [first, second, third] = [cross(a, b), cross(b, c), cross(c, a)];
        return (first > 0 && second > 0 && third > 0) || (first < 0 && second < 0 && third < 0);
      });
    }),
  );
}

export function createGetUp({ body: { segments, limbs, trunk, facing }, muscles, standing, groundBelow }: GetUpOptions) {
  const root = trunk[0]!;
  const weight = segments.reduce((sum, { mass }) => sum + mass, 0) * GRAVITY;
  const reach = Math.max(...limbs.map((limb) => limb.length));
  const trunkOf = (poses: readonly RagdollPose[]): Quaternion => poses[root]!.orientation.clone().multiply(facing);
  /** where the world's up is, seen from the trunk, as it stands */
  const stoodUp = UP.clone().applyQuaternion(trunkOf(standing).invert());
  const floor = Math.min(...standing.map(({ start, end }, i) => Math.min(start.y - segments[i]!.thickness[0], end.y - segments[i]!.thickness[1])));
  const height = standing[root]!.start.y - floor;
  const joints = segments.flatMap((segment, i) => (segment.parent >= 0 && !segment.isCarried ? [i] : []));

  const limbJoints = new Set(limbs.flatMap((limb) => limb.segments));
  const anglesOf = (poses: readonly RagdollPose[], i: number): number[] => {
    const { parent, frame } = segments[i]!;
    return measureTurn(poses[parent]!.orientation.clone().multiply(frame).invert().multiply(poses[i]!.orientation));
  };
  /** hands and feet as they are when it stands, which puts them down; everything else is left slack */
  const placing = new Map(joints.filter((i) => limbJoints.has(i)).map((i) => [i, anglesOf(standing, i)]));
  const slack = new Map(joints.filter((i) => !limbJoints.has(i)).map((i) => [i, [0, 0, 0]]));

  /** the joint aims of one pose; `isMirrored` swaps left and right */
  const aimsOf = (digits: string, isMirrored: boolean): Map<number, number[]> => {
    const at = ([min, max]: readonly [number, number], k: number): number => {
      const digit = digits[k];
      return digit === '0' ? min : digit === '2' ? max : MathUtils.clamp(0, min, max);
    };
    const opposite = (range: readonly [number, number], k: number): number => (isMirrored ? at([range[1], range[0]], k) : at(range, k));
    const aims = new Map<number, number[]>();
    for (const i of joints) {
      const { bend, twist, side } = segments[i]!.joint;
      aims.set(i, [at(bend, 12), opposite(twist, 13), opposite(side, 14)]);
    }
    for (const limb of limbs) {
      const isLeft = limb.side > 0 !== isMirrored;
      const first = ((isLeft ? 0 : 2) + (limb.isFront ? 0 : 1)) * 3;
      limb.segments.forEach((i, j) => {
        const { bend, side } = segments[i]!.joint;
        if (aims.has(i)) aims.set(i, j === 0 ? [at(bend, first), 0, at(side, first + 1)] : [at(bend, first + 2), 0, 0]);
      });
    }
    return aims;
  };

  let isBelly: boolean | undefined;
  /**
   * Which sequence and which pose of it: of turning over, kept while it is on its belly so that falling back goes on
   * with the next, and of getting up from the belly, whose first is putting hands and feet down.
   */
  const turning = { sequence: 0, step: 0, isMirrored: false };
  const rising = { sequence: 0, step: 0, isMirrored: false };
  let aims: Map<number, number[]> | undefined;
  /** the nearest the trunk has come in this pose, for how long no nearer, and how long it lasts */
  let [best, waited, time] = [-1, 0, 0];

  const uprightOf = (lies: Quaternion): number => UP.clone().applyQuaternion(lies.clone().invert()).dot(stoodUp);

  const tip = (poses: readonly RagdollPose[], limb: Limb): Vector3 => poses[limb.segments.at(-1)!]!.end;
  const thickness = (limb: Limb): number => segments[limb.segments.at(-1)!]!.thickness[1];
  /** the limbs it stands on: the humanoid's feet, not its hands */
  const feet = limbs.filter((limb) => tip(standing, limb).y - thickness(limb) - floor < reach * CONTACT);
  const margin = Math.max(...feet.map((limb) => segments[limb.segments.at(-1)!]!.length));

  /** whether its weight is over those of its feet that touch the ground */
  const isOverFeet = (poses: readonly RagdollPose[]): boolean => {
    const touching = feet.flatMap((limb) => {
      const end = tip(poses, limb);
      const ground = groundBelow(end, height);
      return ground !== null && end.y - thickness(limb) - ground < reach * CONTACT ? [end] : [];
    });
    const center = segments.reduce((sum, { mass }, i) => sum.addScaledVector(poses[i]!.start.clone().add(poses[i]!.end), mass / 2), new Vector3());
    return isWithin(center.multiplyScalar(GRAVITY / weight), touching, margin);
  };

  /** whether the movement can take over from where it is now */
  const canCarry = (poses: readonly RagdollPose[]): boolean => {
    if (uprightOf(trunkOf(poses)) < CARRIED) return false;
    const { start } = poses[root]!;
    const ground = groundBelow(start, height * 2);
    return ground !== null && start.y - ground < height * AIRBORNE && isOverFeet(poses);
  };

  return {
    get isStanding() {
      return canCarry(muscles.pose());
    },
    /** call before the ragdoll's update */
    update(dt: number): void {
      const poses = muscles.pose();
      if (canCarry(poses)) return;
      const lies = trunkOf(poses);
      const upright = uprightOf(lies);
      // the one question: does the belly point toward the ground, that is, the back up
      const belly = new Vector3(0, 1, 0).applyQuaternion(lies).y > 0;
      if (belly !== isBelly) {
        // the side that is up pushes first
        const isLeftUp = new Vector3(1, 0, 0).applyQuaternion(lies).y > 0;
        if (isBelly === undefined) turning.isMirrored = rising.isMirrored = isLeftUp;
        // back over onto its back: the push that was stopped did not do it, so the next one
        else if (!belly) turning.step++;
        else Object.assign(rising, { sequence: 0, step: 0 });
        isBelly = belly;
        aims = undefined;
      }
      const at = belly ? rising : turning;
      if (upright > best + PROGRESS) [best, waited] = [upright, 0];
      else waited += dt;
      time += dt;
      if (aims && (waited > STALLED || time > LONGEST)) {
        aims = undefined;
        at.step++;
      }
      const list = belly ? [undefined, ...RISING] : TURNING;
      const current = list[at.sequence % list.length];
      const own = current?.poses.split(' ');
      if (at.step >= (own?.length ?? 1)) {
        at.step = 0;
        at.sequence++;
        // every other round through all of them the other way about
        if (at.sequence % list.length === 0) at.isMirrored = !at.isMirrored;
        return;
      }
      if (!aims) {
        aims = own ? aimsOf(own[at.step]!, at.isMirrored) : placing;
        [best, waited, time] = [upright, 0, 0];
      }
      const power = (current?.strength ?? PLACE) * weight * reach;
      if (!current) muscles.drive(slack, 0, weight * reach * DAMPING * DAMPING);
      muscles.drive(aims, power, power * DAMPING);
    },
  };
}
