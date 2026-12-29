/**
 * Getting up, one rule for every body. Muscles work only to turn over: while the belly does not point toward the ground
 * at all, sequences of muscle aims push in the physics world. The tick it does, the movement takes over from the very
 * pose it lies in (`takeover.ts`). Design: `docs/GETTING_UP.md`.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { LimbBody } from './limb';
import { type RagdollPose } from './ragdoll';
import { WORLD_UP } from './math';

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
 * The sequences to turn over from the back, found by a search over the bodies (see the doc). Each pose is 15 digits, 0 the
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
const DAMPING = 0.1;
/** how near the ground a part of it touches it, share of the longest limb */
const CONTACT = 0.12;
/** what counts as getting further, seconds without it that end a pose, and the most one takes */
const [PROGRESS, STALLED, LONGEST] = [0.02, 0.25, 1.2];


export function createGetUp({ body: { segments, limbs, trunk, facing }, muscles, standing, groundBelow }: GetUpOptions) {
  const root = trunk[0]!;
  const weight = segments.reduce((sum, { mass }) => sum + mass, 0) * GRAVITY;
  const reach = Math.max(...limbs.map((limb) => limb.length));
  const trunkOf = (poses: readonly RagdollPose[]): Quaternion => poses[root]!.orientation.clone().multiply(facing);
  /** where the world's up is, seen from the trunk, as it stands */
  const stoodUp = WORLD_UP.clone().applyQuaternion(trunkOf(standing).invert());
  const height = standing[root]!.start.y - Math.min(...standing.map(({ start, end }) => Math.min(start.y, end.y)));
  const joints = segments.flatMap((segment, i) => (segment.parent >= 0 && !segment.isCarried ? [i] : []));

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

  /** which sequence and which pose of it */
  const at = { sequence: 0, step: 0, isMirrored: false };
  let isStarted = false;
  let aims: Map<number, number[]> | undefined;
  /** the nearest the trunk has come in this pose, for how long no nearer, and how long it lasts */
  let [best, waited, time] = [-1, 0, 0];

  const uprightOf = (lies: Quaternion): number => WORLD_UP.clone().applyQuaternion(lies.clone().invert()).dot(stoodUp);

  const isTouching = (poses: readonly RagdollPose[]): boolean =>
    poses.some(({ start, end }, i) => [start, end].some((point) => {
      const ground = groundBelow(point, height * 2);
      return ground !== null && point.y - segments[i]!.thickness[0] - ground < reach * CONTACT;
    }));

  /** whether the belly points toward the ground at all, that is, the back up, and it is down on it */
  const canCarry = (poses: readonly RagdollPose[]): boolean => WORLD_UP.clone().applyQuaternion(trunkOf(poses)).y > 0 && isTouching(poses);

  return {
    get isStanding() {
      return canCarry(muscles.pose());
    },
    /** call before the ragdoll's update */
    update(dt: number): void {
      const poses = muscles.pose();
      if (canCarry(poses)) return;
      const lies = trunkOf(poses);
      // in the air: it falls
      if (!isTouching(poses)) return;
      const upright = uprightOf(lies);
      // the side that is up pushes first
      if (!isStarted) at.isMirrored = new Vector3(1, 0, 0).applyQuaternion(lies).y > 0;
      isStarted = true;
      if (upright > best + PROGRESS) [best, waited] = [upright, 0];
      else waited += dt;
      time += dt;
      if (aims && (waited > STALLED || time > LONGEST)) {
        aims = undefined;
        at.step++;
      }
      const current = TURNING[at.sequence % TURNING.length]!;
      const own = current.poses.split(' ');
      if (at.step >= own.length) {
        at.step = 0;
        at.sequence++;
        // every other round through all of them the other way about
        if (at.sequence % TURNING.length === 0) at.isMirrored = !at.isMirrored;
        return;
      }
      if (!aims) {
        aims = aimsOf(own[at.step]!, at.isMirrored);
        [best, waited, time] = [upright, 0, 0];
      }
      const power = current.strength * weight * reach;
      muscles.drive(aims, power, power * DAMPING);
    },
  };
}
