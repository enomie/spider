/**
 * The one description of a body for every creature, skeleton animal and the humanoid: its segments, the trunk and the
 * limbs it walks on. Built from a creature definition in `creature-ragdoll.ts`, from a skeleton in
 * `skeleton/limb-body.ts`.
 */
import type { Quaternion } from 'three';
import type { RagdollSegment } from './ragdoll';

export interface Limb {
  /** from the trunk outwards */
  segments: readonly number[];
  /** the segment it hangs on */
  mount: number;
  /** of all its segments */
  length: number;
  /** +1 left, -1 right */
  side: 1 | -1;
  isFront: boolean;
}

export interface LimbBody {
  segments: readonly RagdollSegment[];
  limbs: readonly Limb[];
  /** the first one's back says how the body lies */
  trunk: readonly number[];
  /** from that segment's orientation to the body's: x to its left, y out of its back, z toward its head */
  facing: Quaternion;
}

export const createLimb = (segments: readonly RagdollSegment[], chain: readonly number[], side: 1 | -1, isFront: boolean): Limb => ({
  segments: chain,
  mount: segments[chain[0]!]!.parent,
  length: chain.reduce((sum, i) => sum + segments[i]!.length, 0),
  side,
  isFront,
});

/**
 * Every creature walks on front and hind limbs: the front half of its leg pairs, rounded up, are front limbs (arms), the
 * rest hind limbs. So 4 of 8 legs, 4 of 6 and 2 of 4 are front ones. Pincers and other appendages do not count.
 */
export const isFrontPair = (pair: number, pairs: number): boolean => pair < Math.ceil(pairs / 2);
