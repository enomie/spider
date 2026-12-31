/** What the locomotion takes from a skeleton's rest pose: its legs, their feet, and how high the body is carried. */
import { Quaternion, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import type { FootDefinition } from './footwork';
import { isFrontPair } from '../limb';
import { LATERAL } from './locomotion-axes';
import { computePose, levelPitch, measureGroundOffset } from './skeleton';
import { RADIANS } from '../math';
import type { Segment } from '../../shared/skeleton/segment-types';

/** order of the legs: pair by pair, left before right */
export const NAMES = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'] as const;

function findChain(segments: readonly Segment[], side: 'Left' | 'Right', isFront: boolean): Paw['chain'] {
  const find = (name: string) => segments.findIndex((s) => s.id === `${name}${side}`);
  return isFront
    ? { blade: find('shoulderBlade'), upper: find('upperArm'), lower: find('forearm'), meta: find('metacarpus'), toes: find('frontToes') }
    : { upper: find('thigh'), lower: find('shank'), meta: find('metatarsus'), toes: find('hindToes') };
}

export interface Paw {
  name: (typeof NAMES)[number];
  /** skeleton indices from the mount down */
  chain: { blade?: number; upper: number; lower: number; meta: number; toes: number };
  isFront: boolean;
  /** toe joint at rest, in body space: left, forward */
  rest: { x: number; z: number; height: number };
  /** where the toe joint is, world */
  point: Vector3;
  isSwinging: boolean;
  /** share of its swing done */
  progress: number;
  /** the surface under it */
  normal: Vector3;
  /** claws out, holding on around a steep surface */
  isGripping: boolean;
  /** how far the claws are out, 0..1 */
  claws: number;
}

/** how far back over its flat foot one stands, share of the way from toes to ankle */
const OVER_HEEL = 0.55;

export function createRig(definition: SkeletonDefinition, animal: AnimalMotion, segments: readonly Segment[]) {
  // the rest pose on level ground, root above the origin: all offsets are taken from it
  const pitch = levelPitch(segments);
  const restPose = computePose(segments, {}, new Vector3(0, definition.rootHeight, 0), new Quaternion().setFromAxisAngle(LATERAL, pitch));
  const lift = measureGroundOffset(segments, restPose, () => 0);
  const rootHeight = definition.rootHeight + lift;
  /** of the body path over the surface */
  const height = rootHeight * animal.mover.stance;

  const chains = NAMES.map((name) => findChain(segments, name.endsWith('Left') ? 'Left' : 'Right', name.startsWith('front')));
  const restAt = (index: number) => restPose[index]!.start.clone().setY(restPose[index]!.start.y + lift);
  const frontZ = restAt(chains[0]!.toes).z;
  const hindZ = restAt(chains[2]!.toes).z;
  const feet = chains.map((chain, i): FootDefinition => {
    const toe = restAt(chain.toes);
    const mount = restAt(chain.upper);
    const girdleZ = i < 2 ? frontZ : hindZ;
    return {
      isFront: isFrontPair(Math.floor(i / 2), 2),
      side: i % 2 === 0 ? 1 : -1,
      rest: { x: toe.x, z: toe.z - girdleZ, height: segments[chain.toes]!.definition.thickness[0] },
      mount: new Vector3(mount.x, mount.y - animal.mover.squat - height, mount.z - girdleZ),
      length: [chain.upper, chain.lower, chain.meta].reduce((sum, bone) => sum + segments[bone]!.definition.length, 0),
    };
  });
  /** shoulders and hips from their girdles, the middle of both sides */
  const [shoulders, hips] = [feet[0]!.mount, feet[2]!.mount].map((mount) => mount.clone().setX(0)) as [Vector3, Vector3];
  /** how high it reaches standing and ducked, without its tail, and how far its head is ahead of the shoulders */
  const topOf = (pose: typeof restPose) =>
    Math.max(...pose.flatMap(({ start, end }, i) => (segments[i]!.id.startsWith('tail') ? [] : [start.y, end.y]))) + lift;
  const necks = segments.filter((s) => s.id.startsWith('neck'));
  const lowered = computePose(
    segments, Object.fromEntries(necks.map((s) => [s.definition.name, { bend: animal.duck.neck / necks.length }])),
    new Vector3(0, definition.rootHeight, 0), new Quaternion().setFromAxisAngle(LATERAL, pitch),
  );
  const standing = topOf(restPose) - animal.mover.squat;
  /** between the two: what it gets under only ducked */
  const headroom = { low: topOf(lowered) - animal.mover.squat - height * animal.duck.depth, high: standing };
  const snout = Math.max(...restPose.map(({ end }) => end.z)) - frontZ;
  // how far the hips rise from where they are carried on all fours, standing on legs stretched as two legs have them
  const straight = [chains[2]!.upper, chains[2]!.lower].reduce((sum, bone) => sum + segments[bone]!.definition.length, 0);
  // the ankle stands as high over the ground as reared up it has it: as at rest, or lower on a foot set flat
  const sole = animal.posture?.metatarsus;
  const ankle = sole === undefined
    ? restAt(chains[2]!.meta).y
    : restAt(chains[2]!.toes).y - segments[chains[2]!.meta]!.definition.length * Math.sin(sole * RADIANS);
  const rearLift = animal.twoLegs ? Math.max(0, straight * animal.twoLegs.stands + ankle - (height + feet[2]!.mount.y)) : 0;
  // how far the hips stand ahead of the hind paws on all fours: reared up they go back over them
  // standing on a flat foot, the hips are over its heel half, not over its toes
  const overHeel = sole === undefined ? 0 : OVER_HEEL * segments[chains[2]!.meta]!.definition.length * Math.cos(sole * RADIANS);
  const hipsAhead = feet[2]!.mount.z - feet[2]!.rest.z + overHeel;
  return { hipsAhead, rearLift, headroom, snout, pitch, restPose, height, chains, restAt, frontZ, hindZ, feet, shoulders, hips };
}

export type Rig = ReturnType<typeof createRig>;
