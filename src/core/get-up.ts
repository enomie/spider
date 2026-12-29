/**
 * Getting up, one rule for every body, by nothing but the muscles of its limbs in the physics world (read how it lies,
 * then act): on its back it draws hands and feet in, reads which way it is tipped and pushes once with the limbs of the
 * other side; on its belly it puts hands and feet under itself and straightens. Whether it stands is asked every tick.
 * Design: `docs/GETTING_UP.md`.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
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
  /** the segments as the movement stands, anywhere: only how they lie to each other and to the up is read */
  standing: readonly RagdollPose[];
  /** height of the ground under a point, looked for this far above and below it; null without ground */
  groundBelow: (point: Vector3, depth: number) => number | null;
  /**
   * Share of the standing height the trunk has to reach by the muscles before the movement takes over; 0 for a movement
   * that starts from a low body and raises it on its planted feet.
   */
  high: number;
}

const UP = new Vector3(0, 1, 0);
/** how far the back points up for it to lie on its belly, and down for it to be on its back again: -1..1 */
const [BELLY, BACK] = [0.6, -0.2];
/** how near the trunk is to the way it stands (cosine) for the legs to take their standing angles, and to stand */
const [UPRIGHT, LEVEL] = [0.8, 0.9];
/** how far the weight may be beside its support, share of the standing height */
const BESIDE = 0.15;
/** how close to the ground a hand or foot counts as on it, share of the standing height */
const TOUCH = 0.08;
/** body weights times the longest limb, per radian: drawing in, standing, and pushing off, which grows while in vain */
const GATHER = 0.6;
const STAND = 1;
const PUSH = { least: 3, most: 12, growth: 1.4 };
const DAMPING = 0.1;
/** seconds drawing in and one push take at most, for a limb `QUICK_REACH` long; longer limbs take longer */
const [DRAW_TIME, PUSH_TIME] = [0.6, 0.7];
const QUICK_REACH = 0.5;
/** the least time the limbs get to draw in, seconds */
const DRAW_LEAST = 0.2;
/** a joint this close to its aim has arrived, radians */
const ARRIVED = 0.2;
/** the side axis points this far up or down for it to be tipped to a side */
const TIPPED = 0.08;
/** how far a push aims, in limb lengths: far enough to mean the direction */
const FAR = 4;
/** what counts as getting further, and seconds without it that end a push */
const [PROGRESS, STALLED] = [0.02, 0.2];
/** how far out a push goes, against how far down */
const OUTWARD = 0.8;
/** seconds between two looks for where hands and feet should go */
const AIM_EVERY = 0.15;
/** how fast an aim moves past a standing angle that is not reached, and how far at most, radians */
const CORRECTION = 1.5;
const MOST_CORRECTION = 0.5;

const axis = (q: Quaternion, x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyQuaternion(q);
const inverseOf = (q: Quaternion): Quaternion => q.clone().invert();
/** the turn of [bend, twist, side], the inverse of `measureTurn` */
const toTurn = ([bend = 0, twist = 0, side = 0]: readonly number[]): Quaternion => {
  const angle = Math.hypot(bend, side);
  const swing = angle > 1e-9 ? new Quaternion().setFromAxisAngle(new Vector3(bend / angle, 0, side / angle), angle) : new Quaternion();
  return swing.multiply(new Quaternion().setFromAxisAngle(UP, twist));
};
/** which way a trunk is turned about the vertical, read from its left or, with that upright, from its head */
const headingOf = (trunk: Quaternion): number => {
  const left = axis(trunk, 1, 0, 0).setY(0);
  if (left.length() < 0.3) left.crossVectors(UP, axis(trunk, 0, 0, 1).setY(0));
  return Math.atan2(-left.z, left.x);
};
/** how far `point` is beside the ground the `support` points span, on the level */
function besideSupport(point: Vector3, support: readonly Vector3[]): number {
  const around = support.map((p) => Math.atan2(p.z - point.z, p.x - point.x)).sort((a, b) => a - b);
  const gaps = around.map((angle, i) => (i + 1 < around.length ? around[i + 1]! : around[0]! + 2 * Math.PI) - angle);
  if (support.length > 2 && Math.max(...gaps) < Math.PI) return 0;
  let nearest = Infinity;
  for (const a of support) {
    for (const b of support) {
      const [x, z] = [b.x - a.x, b.z - a.z];
      const share = MathUtils.clamp(((point.x - a.x) * x + (point.z - a.z) * z) / (x * x + z * z || 1), 0, 1);
      nearest = Math.min(nearest, Math.hypot(a.x + x * share - point.x, a.z + z * share - point.z));
    }
  }
  return nearest;
}

export function createGetUp({ body: { segments, limbs, trunk, facing }, muscles, standing, groundBelow, high }: GetUpOptions) {
  const root = trunk[0]!;
  const weight = segments.reduce((sum, { mass }) => sum + mass, 0) * GRAVITY;
  const reach = Math.max(...limbs.map((limb) => limb.length));
  const pace = Math.max(1, Math.sqrt(reach / QUICK_REACH));
  const trunkOf = (poses: readonly RagdollPose[]): Quaternion => poses[root]!.orientation.clone().multiply(facing);

  /** each limb with all that hangs on its last segment: what of it may touch the ground */
  const ends = limbs.map((limb) => {
    const below = new Set([limb.segments.at(-1)!]);
    segments.forEach(({ parent }, i) => below.has(parent) && below.add(i));
    return [...below];
  });
  const lowestOf = (poses: readonly RagdollPose[], own: readonly number[]): number =>
    Math.min(...own.map((i) => Math.min(poses[i]!.start.y - segments[i]!.thickness[0], poses[i]!.end.y - segments[i]!.thickness[1])));

  /** the joint angles of a segment against its parent */
  const anglesOf = (poses: readonly RagdollPose[], i: number): number[] => {
    const { parent, frame } = segments[i]!;
    return measureTurn(inverseOf(poses[parent]!.orientation.clone().multiply(frame)).multiply(poses[i]!.orientation));
  };
  const joints = segments.flatMap((segment, i) => (segment.parent >= 0 && !segment.isCarried ? [i] : []));
  const stood = new Map(joints.map((i) => [i, anglesOf(standing, i)]));

  const stoodTrunk = trunkOf(standing);
  /** where the world's up is, seen from the trunk, as it stands */
  const stoodUp = UP.clone().applyQuaternion(inverseOf(stoodTrunk));
  const stoodHeading = new Quaternion().setFromAxisAngle(UP, -headingOf(stoodTrunk));
  const floor = Math.min(...ends.map((own) => lowestOf(standing, own)));
  const height = standing[root]!.start.y - floor;
  /** from the mount of each limb to its end as it stands, heading taken out, and how high that end is */
  const stance = limbs.map((limb) => {
    const end = standing[limb.segments.at(-1)!]!.end;
    return { offset: end.clone().sub(standing[limb.segments[0]!]!.start).applyQuaternion(stoodHeading).setY(0), sole: end.y - floor };
  });

  /**
   * It rolls over the long axis of its trunk, the cheaper way: across a long body that is sideways, across a wide one
   * over head or tail. `across` is that way in the trunk, `halfOf` which half of the body a limb is on.
   */
  const extent = [0, 2].map((k) => {
    const all = trunk.flatMap((i) => {
      const { start, end } = standing[i]!;
      const half = segments[i]!.box ? segments[i]!.box![0] / 2 : segments[i]!.thickness[0];
      return [start, end].flatMap((point) => {
        const at = point.clone().sub(standing[root]!.start).applyQuaternion(inverseOf(stoodTrunk)).getComponent(k);
        return [at - half * (k === 0 ? 1 : 0), at + half * (k === 0 ? 1 : 0)];
      });
    });
    return { size: Math.max(...all) - Math.min(...all), middle: (Math.max(...all) + Math.min(...all)) / 2 };
  });
  const isWide = extent[0]!.size > extent[1]!.size;
  const across = isWide ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
  const halfOf = limbs.map((limb): 1 | -1 => {
    if (!isWide) return limb.side;
    const at = standing[limb.segments.at(-1)!]!.end.clone().sub(standing[root]!.start).applyQuaternion(inverseOf(stoodTrunk)).z;
    return at > extent[1]!.middle ? 1 : -1;
  });

  /** joint angles of a limb that bring its end closest to `target`, searched joint by joint: from those it has and from both ends of the ranges */
  const aimLimb = (poses: readonly RagdollPose[], limb: Limb, target: Vector3): number[][] => {
    const offsets = limb.segments.map((i) => {
      const { parent } = segments[i]!;
      return standing[i]!.start.clone().sub(standing[parent]!.start).applyQuaternion(inverseOf(standing[parent]!.orientation));
    });
    const angles = limb.segments.map((i) => anglesOf(poses, i));
    const miss = (): number => {
      const at = poses[limb.mount]!.start.clone();
      let turned = poses[limb.mount]!.orientation.clone();
      limb.segments.forEach((i, j) => {
        at.add(offsets[j]!.clone().applyQuaternion(turned));
        turned = turned.multiply(segments[i]!.frame).multiply(toTurn(angles[j]!));
      });
      const last = segments[limb.segments.at(-1)!]!;
      return at.add(axis(turned, 0, last.length, 0)).distanceTo(target);
    };
    /** turns one joint axis after the other to what helps most; returns what is left to miss */
    const settle = (): number => {
      let least = miss();
      for (let pass = 0; pass < 2; pass++) {
        limb.segments.forEach((i, j) => {
          const { isHinge, bend, twist, side } = segments[i]!.joint;
          for (const [turn, [min, max]] of (isHinge ? [bend] : [bend, twist, side]).entries()) {
            let best = MathUtils.clamp(angles[j]![turn]!, min, max);
            angles[j]![turn] = best;
            least = miss();
            for (let share = 0; share <= 4; share++) {
              angles[j]![turn] = MathUtils.lerp(min, max, share / 4);
              const off = miss();
              if (off < least) [least, best] = [off, angles[j]![turn]!];
            }
            angles[j]![turn] = best;
          }
        });
      }
      return least;
    };
    let least = settle();
    let found = angles.map((each) => [...each]);
    for (const end of [0, 1]) {
      limb.segments.forEach((i, j) => (angles[j] = [segments[i]!.joint.bend[end]!, 0, 0]));
      const off = settle();
      if (off < least) [least, found] = [off, angles.map((each) => [...each])];
    }
    return found;
  };

  let phase: 'draw' | 'push' | 'stand' = 'draw';
  let time = 0;
  let aimed = 0;
  let strength = PUSH.least;
  let rollSide: 1 | -1 = 1;
  let isStanding = false;
  /** the furthest the back has come in this push, and for how long no further */
  let best = -1;
  let waited = 0;
  let lastHeight: number | undefined;
  const aims = new Map<number, number[]>();
  const past = new Map<number, number>();

  const turnTo = (next: typeof phase): void => {
    phase = next;
    time = 0;
    aimed = 0;
    aims.clear();
    past.clear();
  };

  const aim = (poses: readonly RagdollPose[], limb: Limb, target: Vector3): void => {
    aimLimb(poses, limb, target).forEach((angles, j) => aims.set(limb.segments[j]!, angles));
  };

  const drive = (power: number): void => {
    // what is no limb keeps to how it stands
    const angles = new Map<number, readonly number[]>(joints.map((i) => [i, aims.get(i) ?? stood.get(i)!]));
    muscles.drive(angles, power * weight * reach, power * weight * reach * DAMPING);
  };

  const hasArrived = (poses: readonly RagdollPose[]): boolean =>
    [...aims].every(([i, angles]) => Math.abs(anglesOf(poses, i)[0]! - angles[0]!) < ARRIVED);

  return {
    get isStanding() {
      return isStanding;
    },
    /** call before the ragdoll's update */
    update(dt: number): void {
      const poses = muscles.pose();
      const lies = trunkOf(poses);
      const back = axis(lies, 0, 1, 0).y;
      const upright = UP.clone().applyQuaternion(inverseOf(lies)).dot(stoodUp);
      const tops = poses[root]!.start.y;
      const isStill = lastHeight !== undefined && Math.abs(tops - lastHeight) < height * dt;
      lastHeight = tops;

      // whether it can simply stand already
      const support = limbs.flatMap((limb, i) => {
        const end = poses[limb.segments.at(-1)!]!.end;
        const ground = groundBelow(end, height);
        return ground !== null && lowestOf(poses, ends[i]!) - ground < height * TOUCH ? [end] : [];
      });
      const center = new Vector3();
      poses.forEach(({ start, end }, i) => center.addScaledVector(start.clone().add(end), segments[i]!.mass / 2));
      center.multiplyScalar(GRAVITY / weight);
      const under = groundBelow(poses[root]!.start, height * 2);
      // can it stand: level, its weight over the hands and feet that are down
      isStanding = upright > LEVEL && isStill && under !== null && tops - under >= height * high &&
        support.length > 1 && besideSupport(center, support) < height * BESIDE;
      if (isStanding) return;

      time += dt;
      aimed -= dt;
      const canPushUp = back > BELLY || upright > UPRIGHT;
      if (phase !== 'stand' && canPushUp) turnTo('stand');
      else if (phase === 'stand' && back < BACK && upright < UPRIGHT) turnTo('draw');

      if (phase === 'stand') {
        const heading = new Quaternion().setFromAxisAngle(UP, headingOf(lies));
        // first hands and feet go under it, then it straightens; straightening alone would have to drag them there
        if (upright > UPRIGHT) {
          for (const i of joints) {
            const to = stood.get(i)!;
            const off = MathUtils.clamp((past.get(i) ?? 0) + (to[0]! - anglesOf(poses, i)[0]!) * CORRECTION * dt, -MOST_CORRECTION, MOST_CORRECTION);
            past.set(i, off);
            aims.set(i, [to[0]! + off, to[1]!, to[2]!]);
          }
        } else if (aimed <= 0) {
          // hands and feet under itself
          aimed = AIM_EVERY * pace;
          limbs.forEach((limb, i) => {
            const mount = poses[limb.segments[0]!]!.start;
            const target = stance[i]!.offset.clone().applyQuaternion(heading).add(mount);
            target.y = (groundBelow(mount, height * 2) ?? mount.y - height) + stance[i]!.sole;
            aim(poses, limb, target);
          });
        }
        drive(STAND);
        return;
      }

      if (phase === 'draw') {
        if (aimed <= 0) {
          aimed = Infinity;
          for (const limb of limbs) aim(poses, limb, poses[limb.segments[0]!]!.start);
        }
        drive(GATHER);
        if (time < DRAW_TIME * pace && !(time > DRAW_LEAST && hasArrived(poses))) return;
        // how is it tipped now: the lower side leads, the other one pushes
        const lean = axis(lies, across.x, 0, across.z).y;
        if (Math.abs(lean) > TIPPED) rollSide = lean > 0 ? -1 : 1;
        turnTo('push');
        [best, waited] = [back, 0];
        // where the pushing side is while it lies on its back, whatever it has turned to by now
        const long = isWide ? axis(lies, 1, 0, 0) : axis(lies, 0, 0, 1);
        const out = new Vector3().crossVectors(UP, long).setY(0).normalize().multiplyScalar(isWide ? -rollSide : rollSide);
        const toward = new Vector3(0, -1, 0).addScaledVector(out, OUTWARD).normalize();
        limbs.forEach((limb, i) => {
          const mount = poses[limb.segments[0]!]!.start;
          aim(poses, limb, halfOf[i] === rollSide ? mount : mount.clone().addScaledVector(toward, limb.length * FAR));
        });
        return;
      }

      drive(strength);
      // on for as long as the body follows
      if (back > best + PROGRESS) [best, waited] = [back, 0];
      else waited += dt;
      if (time < PUSH_TIME * pace || (waited < STALLED * pace && time < PUSH_TIME * pace * 3)) return;
      // in vain: harder next time, and at its hardest over the other side
      if (strength >= PUSH.most) {
        rollSide = rollSide === 1 ? -1 : 1;
        strength = PUSH.least;
      } else strength = Math.min(PUSH.most, strength * PUSH.growth);
      turnTo('draw');
    },
  };
}
