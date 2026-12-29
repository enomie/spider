/**
 * Push off out of the gait, for any body with legs: which limbs push now, and how much of the body's full push they
 * give. There is no timer: a jump waits until a limb that can push is planted.
 */
/** a planted limb that has trailed this share of its length is spent; one limb alone gives this share of the full push */
export const TRAIL = 0.17;
export const LONE_PUSH = 0.85;

export interface PushLimb {
  isFront: boolean;
  isSwinging: boolean;
  /** how far ahead of its place under the body it is, meters; negative trails */
  ahead: number;
}

/**
 * The push limbs as the legs are now; empty: wait for the next footfall. A planted limb that has trailed more than
 * `trail` is spent. A body with hind legs needs one of them among those that push.
 */
export function findPushLimbs(limbs: readonly PushLimb[], trail: number): number[] {
  const able = limbs.flatMap((limb, i) => (!limb.isSwinging && limb.ahead > -trail ? [i] : []));
  const needsHind = limbs.some((limb) => !limb.isFront);
  return !needsHind || able.some((i) => !limbs[i]!.isFront) ? able : [];
}

/** share of the full push: from `lone` with a single limb to 1 with all of them */
export const pushShare = (pushing: number, limbs: number, lone: number): number =>
  lone + ((1 - lone) * (pushing - 1)) / Math.max(1, limbs - 1);
