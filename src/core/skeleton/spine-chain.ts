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
  spring?: Partial<Record<Segment['definition']['part'], SpringSettings>>;
}

export interface SpringSettings {
  root: number;
  tip: number;
  damping: number;
  droop: number;
  most: number;
}

/** rounds of giving way per pose */
const PASSES = 10;
/** depth that counts as touching, meters */
const SLACK = 0.005;
/** a push this much against a segment's own direction cannot be turned away from: it goes over or under instead */
const HEAD_ON = -0.7;
const UNTURNED = new Quaternion();
const DOWN = new Vector3(0, -1, 0);
/** longest step a spring is followed, and the most caught up on, seconds */
const SPRING_STEP = 1 / 120;
const MOST_CAUGHT_UP = 0.25;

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
  /** of each sprung joint: where it points in the world, how fast it turns, and its place along its part, 0..1 */
  const sprung = new Map(
    members.flatMap((i) => {
      const { part } = segments[i]!.definition;
      const own = settings.spring?.[part];
      if (!own) return [];
      const depth = above.get(i)!.filter((j) => segments[j]!.definition.part === part).length - 1;
      const length = members.filter((j) => segments[j]!.definition.part === part).length;
      const share = depth / Math.max(1, length - 1);
      return [[i, { ...own, share, held: new Quaternion(), velocity: new Vector3() }] as const];
    }),
  );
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

  const along = new Vector3();
  const spin = new Vector3();
  const goal = new Quaternion();
  const step = new Quaternion();
  /** lets joint `i`, posed and carried by its parent, lag, swing past and sag */
  const spring = (poses: SegmentPose[], i: number, dt: number): void => {
    const joint = sprung.get(i);
    if (!joint) return;
    const own = poses[i]!.orientation;
    along.set(0, 1, 0).applyQuaternion(own);
    goal.identity().rotateTowards(step.setFromUnitVectors(along, DOWN), joint.droop).multiply(own);
    if (isFirst) joint.held.copy(goal);
    const rate = joint.root + (joint.tip - joint.root) * joint.share;
    for (let left = Math.min(dt, MOST_CAUGHT_UP); left > 1e-9; left -= SPRING_STEP) {
      const tick = Math.min(left, SPRING_STEP);
      // the turn still to go, as axis times angle
      step.copy(joint.held).invert().premultiply(goal);
      if (step.w < 0) step.set(-step.x, -step.y, -step.z, -step.w);
      const sine = Math.hypot(step.x, step.y, step.z);
      const factor = sine > 1e-9 ? (2 * Math.atan2(sine, step.w)) / sine : 2;
      spin.set(step.x, step.y, step.z).multiplyScalar(factor * rate * rate);
      joint.velocity.addScaledVector(spin, tick).multiplyScalar(Math.exp(-2 * joint.damping * rate * tick));
      const speed = joint.velocity.length();
      if (speed > 1e-9) joint.held.premultiply(step.setFromAxisAngle(spin.copy(joint.velocity).divideScalar(speed), speed * tick));
    }
    const lag = joint.held.angleTo(goal);
    if (lag > joint.most) joint.held.slerp(goal, 1 - joint.most / lag);
    swing(poses, i, joint.held.clone().multiply(own.clone().invert()));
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
      spring(poses, i, dt);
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
        // what stops against something loses its swing
        for (const each of below.get(j)!) {
          const joint = sprung.get(each);
          if (!joint) continue;
          joint.held.premultiply(turn);
          joint.velocity.multiplyScalar(0.5);
        }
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
