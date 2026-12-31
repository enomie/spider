/** A built skeleton and how it is posed. */
import type { Quaternion, Vector3 } from 'three';
import type { SegmentDefinition } from './skeleton-definition';

/** one segment of a built skeleton; mirrored definitions give two */
export interface Segment {
  id: string;
  /** index of the parent, -1 for the root */
  parent: number;
  /** 1 left or middle, -1 right */
  sign: 1 | -1;
  definition: SegmentDefinition;
}

/** joint angles in degrees and slide in meters, by segment id, else by definition name for both sides of a pair */
export type JointAngles = Readonly<
  Record<string, Partial<Record<'bend' | 'twist' | 'side' | 'slide', number>> | undefined>
>;

export interface SegmentPose {
  start: Vector3;
  end: Vector3;
  orientation: Quaternion;
}
