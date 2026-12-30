/**
 * Headless measurement of getting up on a flat floor: every body laid on its belly, side or back, then the seconds
 * until the movement takes over, whether it lies belly down then,
 * and from there until it walks. Measuring support, used by a throwaway test.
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

/** simulated seconds: to come to lie, to reach the takeover, to walk off after it */
const [SETTLE, GET_UP, READY] = [3, 30, 8];
/** belly down: the back within this of the world's up (cosine) when the movement takes over */
export const BELLY_DOWN = Math.cos(Math.PI / 4);
/** ready: the shown trunk travels at this share of its usual walking speed, over a window of seconds */
const [PACE, WINDOW] = [0.5, 0.25];
/** pass mark for ready, seconds after the takeover with forward held */
export const READY_WITHIN = 0.3;
/** meters above the floor it is let go from */
const DROP = 0.05;
const FORWARD = { x: 0, z: 1 };

export interface Measurement {
  /** seconds until the movement takes over; null when it never does */
  takeover: number | null;
  /** the back's direction dotted with the world's up at the takeover (or at giving up), 1 = belly flat down */
  belly: number;
  /** seconds from the takeover, forward held, until it walks; null when it does not */
  ready: number | null;
}

/** turns all `points` and `turns` by `turn` around the first point's place, then puts the lowest just over the floor */
function lay(points: Vector3[], turns: Quaternion[], turn: Quaternion): void {
  const middle = points[0]!.clone();
  for (const point of points) point.sub(middle).applyQuaternion(turn).add(middle);
  for (const each of turns) each.premultiply(turn);
  const lowest = Math.min(...points.map((point) => point.y));
  for (const point of points) point.y += DROP - lowest;
}

/** horizontal meters per second of each window while `advance` steps the walk */
function* paces(limit: number, advance: () => Vector3): Generator<[number, number]> {
  const places: Vector3[] = [advance().clone()];
  const span = Math.round(WINDOW / FRAME);
  for (let i = 1; i * FRAME <= limit; i++) {
    places.push(advance().clone());
    if (i >= span) yield [(i - span) * FRAME, Math.hypot(places[i]!.x - places[i - span]!.x, places[i]!.z - places[i - span]!.z) / WINDOW];
  }
}

/** the pace of a fresh one, after it has got going */
function usualPace(advance: () => Vector3): number {
  const all = [...paces(3, advance)].filter(([time]) => time > 1).map(([, pace]) => pace);
  return all.reduce((sum, pace) => sum + pace, 0) / all.length;
}

function awaitWalk(limit: number, usual: number, advance: () => Vector3): number | null {
  for (const [time, pace] of paces(limit, advance)) if (pace >= PACE * usual) return time;
  return null;
}

const backUp = (poses: readonly SegmentPose[], { trunk, facing }: { trunk: readonly number[]; facing: Quaternion }): number =>
  new Vector3(0, 1, 0).applyQuaternion(poses[trunk[0]!]!.orientation.clone().multiply(facing)).y;

export function measureCreature(definition: CreatureDefinition, lying: Lying): Measurement {
  const slow = slowness(definition.scale);
  const world = createWorld();
  const creature = createCreature({ rapier: RAPIER, world, definition });
  const stance = snapshotPose(creature.pose);
  const freshWorld = createWorld();
  const fresh = createCreature({ rapier: RAPIER, world: freshWorld, definition });
  const usual = usualPace(() => (fresh.update(FRAME, FORWARD), fresh.pose.bodyNodes[0]!));
  freshWorld.free();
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
  const belly = backUp(ragdoll.muscles.pose(), body);
  ragdoll.dispose();
  if (!isTaken) {
    world.free();
    return { takeover: null, belly, ready: null };
  }
  creature.takeOver(creature.pose);
  const ready = awaitWalk(READY * slow, usual, () => (creature.update(FRAME, FORWARD), creature.pose.bodyNodes[0]!));
  world.free();
  return { takeover: time, belly, ready };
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
  const freshWorld = createWorld();
  const fresh = build(freshWorld, new Vector3()).walker;
  const usual = usualPace(() => (fresh.update(FRAME, FORWARD), fresh.pose()[root]!.start));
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
  const belly = backUp(stood, limbBody);
  ragdoll.dispose();
  if (!isTaken) return { takeover: null, belly, ready: null };
  const stand = findStand(segments, stance, 0, stood);
  const position = stand.position.clone().setY(surface.groundBelow(stand.position, 0.5, 3) ?? 0);
  // as the demo does: the movement is built anew under it
  const next = createSurface(RAPIER, world).groundBelow(position, 0.5, 3);
  const walker = build(world, position.setY(next ?? position.y)).walker;
  walker.takeOver(stood);
  const ready = awaitWalk(READY * slow, usual, () => (walker.update(FRAME, FORWARD), walker.pose()[root]!.start));
  return { takeover: time, belly, ready };
}
