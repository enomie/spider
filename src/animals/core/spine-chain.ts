/**
 * The free ends of a spine: every segment hangs on its parent at its posed angle and turns away from whatever it, or
 * anything further out, would pass into. Knows nothing about the animal beyond its segments.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import type { Segment, SegmentPose } from './skeleton';

export interface SpineSettings {
  turnRate: number;
  relax: number;
  margin: Partial<Record<Segment['definition']['part'], number>>;
}

/** rounds of giving way per pose */
const PASSES = 10;
/** depth that counts as touching, meters */
const SLACK = 0.005;
/** a push this much against a segment's own direction cannot be turned away from: it goes over or under instead */
const HEAD_ON = -0.7;
const UNTURNED = new Quaternion();

export function createSpineChain(
  segments: readonly Segment[],
  parts: ReadonlySet<Segment['definition']['part']>,
  world: RAPIER.World,
  settings: SpineSettings,
) {
  const members = segments.flatMap((s, i) => (parts.has(s.definition.part) ? [i] : []));
  const isMember = new Set(members);
  /** of each member: itself and everything that hangs on it */
  const below = new Map(members.map((i) => [i, [i]]));
  /** of each member: itself and the members it hangs on, nearest first */
  const above = new Map(members.map((i) => [i, [i]]));
  for (const i of members) {
    for (let j = segments[i]!.parent; isMember.has(j); j = segments[j]!.parent) {
      below.get(j)!.push(i);
      above.get(i)!.push(j);
    }
  }
  /** how far each joint is turned away from its posed angle, against its parent */
  const turns = new Map(members.map((i) => [i, new Quaternion()]));
  /** where it is put down, the chain is out of everything at once */
  let isFirst = true;

  const probe = new Vector3();
  const off = new Vector3();
  const push = new Vector3();
  const point = new Vector3();

  /** turns everything from joint `j` outward about it */
  const swing = (poses: SegmentPose[], j: number, turn: Quaternion): void => {
    const pivot = poses[j]!.start.clone();
    for (const i of below.get(j)!) {
      const own = poses[i]!;
      for (const end of [own.start, own.end]) end.sub(pivot).applyQuaternion(turn).add(pivot);
      own.orientation.premultiply(turn);
    }
  };

  /** the deepest any member is in something: which, the point there into `point`, the way out into `push` */
  const findSunk = (poses: readonly SegmentPose[]): number | null => {
    let worst = SLACK;
    let found: number | null = null;
    for (const i of members) {
      const { thickness, part } = segments[i]!.definition;
      const margin = settings.margin[part] ?? 0;
      for (const [share, radius] of [[0.5, thickness[0]], [1, thickness[1]]] as const) {
        probe.lerpVectors(poses[i]!.start, poses[i]!.end, share);
        const hit = world.projectPoint(probe, false);
        if (!hit) continue;
        off.set(probe.x - hit.point.x, probe.y - hit.point.y, probe.z - hit.point.z);
        const distance = off.length();
        const depth = hit.isInside ? radius + margin + distance : radius + margin - distance;
        if (depth <= worst || distance < 1e-6) continue;
        worst = depth;
        found = i;
        point.copy(probe);
        push.copy(off).multiplyScalar((hit.isInside ? -depth : depth) / distance);
      }
    }
    return found;
  };

  /** turns the chain of `posed` out of the way, `dt` seconds after the last pose */
  const update = (posed: readonly SegmentPose[], dt: number, up: Vector3): SegmentPose[] => {
    const poses = posed.map((p) => ({ start: p.start.clone(), end: p.end.clone(), orientation: p.orientation.clone() }));
    const most = isFirst ? Math.PI : settings.turnRate * dt;
    const relax = 1 - Math.exp(-settings.relax * dt);
    // from the trunk outward, so every joint turns about where its parent has put it
    for (const i of members) {
      const turn = turns.get(i)!.slerp(UNTURNED, relax);
      const parent = poses[segments[i]!.parent]!.orientation;
      swing(poses, i, parent.clone().multiply(turn).multiply(parent.clone().invert()));
    }
    const spent = new Map<number, number>();
    for (let pass = 0; pass < PASSES; pass++) {
      const k = findSunk(poses);
      if (k === null) break;
      for (const j of above.get(k)!) {
        const pivot = poses[j]!.start;
        const reach = point.clone().sub(pivot);
        const goal = reach.clone().add(push);
        if (push.dot(reach) < HEAD_ON * push.length() * reach.length()) goal.addScaledVector(up, push.length());
        const left = most - (spent.get(j) ?? 0);
        const turn = new Quaternion().rotateTowards(
          new Quaternion().setFromUnitVectors(reach.normalize(), goal.normalize()),
          left / (isFirst ? 1 : 2),
        );
        const angle = turn.angleTo(UNTURNED);
        if (angle < 1e-4) continue;
        spent.set(j, (spent.get(j) ?? 0) + angle);
        const parent = poses[segments[j]!.parent]!.orientation;
        turns.get(j)!.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
        const moved = point.clone().sub(pivot).applyQuaternion(turn).add(pivot);
        swing(poses, j, turn);
        push.sub(moved.clone().sub(point));
        point.copy(moved);
        if (push.dot(push) < SLACK * SLACK) break;
      }
    }
    isFirst = false;
    return poses;
  };

  return { update };
}
