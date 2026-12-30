/**
 * Headless measurement of getting up on a flat floor: every body laid on its belly, side or back, then the seconds
 * until the movement takes over and from there until it stands at rest. Measuring support, used by a throwaway test.
 */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createCreature } from './creature';
import { createCreatureRagdoll, describeCreature, snapshotPose } from './creature-ragdoll';
import { createWorld, FRAME, slowness } from './creature-ragdoll-bench';
import { createGetUp } from './get-up';
import { toLimbBody } from './skeleton/limb-body';
import type { Segment, SegmentPose } from './skeleton/skeleton';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';
import { findStand } from './skeleton/stand';
import type { Walker } from './skeleton/walker';
import { createSurface } from './surface';

export const LYING = { belly: 0, side: Math.PI / 2, back: Math.PI } as const;
export type Lying = keyof typeof LYING;

/** simulated seconds: to come to lie, to reach the takeover, to come to rest after it */
const [SETTLE, GET_UP, REST] = [3, 30, 12];
/** at rest: slower than this, in stance heights per second, for this long, at least this high */
const [QUIET, QUIET_TIME, HIGH] = [0.1, 0.5, 0.85];
/** meters above the floor it is let go from */
const DROP = 0.05;

export interface Measurement {
  /** seconds until the movement takes over; null when it never does */
  takeover: number | null;
  /** seconds from then until at rest; null when it does not come to rest */
  rest: number | null;
  /** trunk height at the end, of its standing height */
  height: number;
}

/** turns all `points` and `turns` by `turn` around the first point's place, then puts the lowest just over the floor */
function lay(points: Vector3[], turns: Quaternion[], turn: Quaternion): void {
  const middle = points[0]!.clone();
  for (const point of points) point.sub(middle).applyQuaternion(turn).add(middle);
  for (const each of turns) each.premultiply(turn);
  const lowest = Math.min(...points.map((point) => point.y));
  for (const point of points) point.y += DROP - lowest;
}

/** steps `advance` until the watched points have rested, high enough, for a while */
function awaitRest(limit: number, size: number, advance: () => Vector3[]): { rest: number | null; height: number } {
  let before = advance().map((point) => point.clone());
  let quiet = 0;
  for (let time = FRAME; time <= limit; time += FRAME) {
    const now = advance();
    const moved = Math.max(...now.map((point, i) => point.distanceTo(before[i]!)));
    before = now.map((point) => point.clone());
    quiet = moved < QUIET * size * FRAME && now[0]!.y > HIGH * size ? quiet + FRAME : 0;
    if (quiet >= QUIET_TIME) return { rest: time - quiet, height: now[0]!.y / size };
  }
  return { rest: null, height: before[0]!.y / size };
}

export function measureCreature(definition: CreatureDefinition, lying: Lying): Measurement {
  const slow = slowness(definition.scale);
  const world = createWorld();
  const creature = createCreature({ rapier: RAPIER, world, definition });
  const stance = snapshotPose(creature.pose);
  const size = stance.bodyNodes[0]!.y;
  const { bodyNodes, bodyOrientations, legs, appendages, orientation } = creature.pose;
  const ahead = new Vector3(0, 0, 1).applyQuaternion(orientation).setY(0).normalize();
  lay(
    [...bodyNodes, ...legs.flatMap((leg) => leg.points), ...appendages.flatMap((each) => each.points)],
    bodyOrientations,
    new Quaternion().setFromAxisAngle(ahead, LYING[lying]),
  );
  const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose: creature.pose });
  for (let t = 0; t < SETTLE * slow; t += FRAME) ragdoll.update(FRAME);
  const { body, toPoses } = describeCreature(definition, creature.pose);
  const surface = createSurface(RAPIER, world, definition.scale ?? 1);
  const gettingUp = createGetUp({ body, muscles: ragdoll.muscles, standing: toPoses(stance), groundBelow: (p, d) => surface.groundBelow(p, d) });
  let time = 0;
  while (!gettingUp.isStanding && time < GET_UP * slow) {
    gettingUp.update(FRAME);
    ragdoll.update(FRAME);
    time += FRAME;
  }
  const isTaken = gettingUp.isStanding;
  ragdoll.dispose();
  if (!isTaken) {
    world.free();
    return { takeover: null, rest: null, height: creature.pose.bodyNodes[0]!.y / size };
  }
  creature.takeOver(creature.pose);
  const after = awaitRest(REST * slow, size, () => {
    creature.update(FRAME);
    return [creature.pose.bodyNodes[0]!, ...creature.pose.legs.map((leg) => leg.points[leg.segmentCount]!)];
  });
  world.free();
  return { takeover: time, ...after };
}

export interface SkeletonBody {
  build: (world: RAPIER.World, position: Vector3) => { walker: Walker; segments: readonly Segment[] };
  scale: number;
  /** its spine stands upright, so belly down is tipped forward */
  isUpright?: boolean;
}

export function measureSkeleton({ build, scale, isUpright }: SkeletonBody, lying: Lying): Measurement {
  const slow = slowness(scale);
  const world = createWorld();
  const built = build(world, new Vector3());
  const stance = built.walker.pose();
  const { segments } = built;
  const root = segments.findIndex((segment) => segment.parent < 0);
  const size = stance[root]!.start.y;
  const posed: SegmentPose[] = stance.map((p) => ({ start: p.start.clone(), end: p.end.clone(), orientation: p.orientation.clone() }));
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), LYING[lying]);
  if (isUpright) turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2));
  lay(posed.flatMap((p) => [p.start, p.end]), posed.map((p) => p.orientation), turn);
  const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses: posed, scale });
  for (let t = 0; t < SETTLE * slow; t += FRAME) ragdoll.update(FRAME);
  const limbBody = toLimbBody(segments, stance, 0);
  const surface = createSurface(RAPIER, world, scale);
  const gettingUp = createGetUp({ body: limbBody, muscles: ragdoll, standing: stance, groundBelow: (p, d) => surface.groundBelow(p, d) });
  let time = 0;
  while (!gettingUp.isStanding && time < GET_UP * slow) {
    gettingUp.update(FRAME);
    ragdoll.update(FRAME);
    time += FRAME;
  }
  const stood = ragdoll.pose();
  const isTaken = gettingUp.isStanding;
  ragdoll.dispose();
  if (!isTaken) return { takeover: null, rest: null, height: stood[root]!.start.y / size };
  const stand = findStand(segments, stance, 0, stood);
  const position = stand.position.clone().setY(surface.groundBelow(stand.position, 0.5, 3) ?? 0);
  // as the demo does: the movement is built anew under it
  const next = createSurface(RAPIER, world).groundBelow(position, 0.5, 3);
  const walker = build(world, position.setY(next ?? position.y)).walker;
  walker.takeOver(stood);
  const watched = [root, ...limbBody.limbs.map((limb) => limb.segments.at(-1)!)];
  const after = awaitRest(REST * slow, size, () => {
    walker.update(FRAME, { x: 0, z: 0 });
    const poses = walker.pose();
    return watched.map((i, k) => (k ? poses[i]!.end : poses[i]!.start));
  });
  return { takeover: time, ...after };
}
