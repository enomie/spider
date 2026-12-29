/** A skeleton as plain data: a tree of segments, one for animation and ragdoll. Lengths in meters, angles in degrees. */

export type Range = readonly [min: number, max: number];

/** turns about the segment's own axes, counted from the rest pose */
export interface JointDefinition {
  /** `hinge` turns about one axis, `ball` about three; `slide` is a hinge that also shifts along the segment */
  kind: 'hinge' | 'ball' | 'slide';
  /** positive turns the far end of a forward segment down, of a hanging one back */
  bend: Range;
  /** about the segment itself */
  twist?: Range;
  /** sideways */
  side?: Range;
  /** shift along the segment, meters */
  slide?: Range;
  /**
   * how far the living limb turns where that is beyond the ranges above, which hold for the ragdoll; degrees, as the
   * left side has them
   */
  living?: Partial<Record<'bend' | 'twist' | 'side', Range>>;
}

export interface SegmentDefinition {
  name: string;
  /** name of the segment it hangs on; none for the root */
  parent?: string;
  /** part of the body it belongs to, scaled together by the proportions */
  part: 'trunk' | 'neck' | 'head' | 'leg' | 'tail';
  /** mounted on both sides: `offset` then points to the left */
  isMirrored?: boolean;
  /** share of the parent's length where it is mounted */
  at: number;
  /** from that point, in body axes: left, up, forward */
  offset: readonly [number, number, number];
  /** elevation in the rest pose: 0 forward, 90 up, -90 down, 180 back */
  direction: number;
  /** swung out of the body's middle plane to its own side, as sprawled legs are; negative swings inward */
  splay?: number;
  length: number;
  /** radius at the joint and at the far end */
  thickness: readonly [number, number];
  /** kilograms */
  mass: number;
  joint?: JointDefinition;
  isSeverable: boolean;
}

/** segments of a chain are numbered; sliders and ranges speak of the chain by its name without the number */
export const groupOf = (name: string): string => name.replace(/\d+$/, '');

export interface SkeletonDefinition {
  /** in an order where every parent comes before its children */
  segments: readonly SegmentDefinition[];
  /** height of the root joint in the rest pose, used until the skeleton is placed on ground */
  rootHeight: number;
}
