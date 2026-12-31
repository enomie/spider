/** Hands an animal's skeleton to the ragdoll: rest frames and joint ranges per segment, the smallest ones carried. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createRagdoll, type RagdollSegment } from '../ragdoll';
import type { Range } from '../../shared/skeleton/skeleton-definition';
import { computePose } from './skeleton';
import { RADIANS } from '../math';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** ears, eyes, pads, digits and thumbs */
const CARRIED = /^(ear|eye|(front|hind)(Toes|Tips|Digit|Middle|Inner|InnerTips|Outer|OuterTips|Outmost|OutmostTips)\d*|\w*[Tt]humb\w*)$/;
const NONE: Range = [0, 0];

/** `use` picks the ranges: of the ragdoll, or with what the living limb adds */
export function toRagdollSegments(segments: readonly Segment[], use: 'ragdoll' | 'living' = 'ragdoll'): RagdollSegment[] {
  const rest = computePose(segments, {}, new Vector3());
  return segments.map(({ parent, sign, definition }, i) => {
    const { joint, length, thickness, mass, name } = definition;
    const radians = ([min, max]: Range, side = 1): Range => {
      const [low, high] = side > 0 ? [min, max] : [-max, -min];
      return [low * RADIANS, high * RADIANS];
    };
    const frame = rest[i]!.orientation.clone();
    if (parent >= 0) frame.premultiply(rest[parent]!.orientation.clone().invert());
    const own = (axis: 'bend' | 'twist' | 'side'): Range => (use === 'living' && joint?.living?.[axis]) || joint?.[axis] || NONE;
    return {
      parent,
      isCarried: CARRIED.test(name),
      length,
      thickness,
      mass,
      frame,
      joint: {
        isHinge: joint?.kind !== 'ball',
        bend: radians(own('bend')),
        twist: radians(own('twist'), sign),
        side: radians(own('side'), sign),
      },
    };
  });
}

interface LimpOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  segments: readonly Segment[];
  poses: readonly SegmentPose[];
  before?: readonly SegmentPose[];
  dt?: number;
  /** size of the animal against a big one */
  scale?: number;
}

export const createSkeletonRagdoll = ({ segments, ...rest }: LimpOptions) =>
  createRagdoll({ ...rest, segments: withWorking(segments) });

/** limp ranges, with the living ones for working muscles */
function withWorking(segments: readonly Segment[]): RagdollSegment[] {
  const living = toRagdollSegments(segments, 'living');
  return toRagdollSegments(segments).map((segment, i) => ({ ...segment, working: living[i]!.joint }));
}
