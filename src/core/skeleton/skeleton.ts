/** Turns a skeleton definition and joint angles into the place of every segment. No scene, no physics. */
import { MathUtils, Euler, Quaternion, Vector3 } from 'three';
import type { Range, SegmentDefinition, SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import { RADIANS } from '../math';

const LATERAL = new Vector3(1, 0, 0);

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

export interface Proportions {
  size: number;
  legs: number;
  trunk: number;
  /** length of the neck */
  neck?: number;
  /** number of segments it is made of; taken by `createTiger`, not by `resize` */
  neckSegments?: number;
}

export function buildSkeleton(definition: SkeletonDefinition): Segment[] {
  const segments: Segment[] = [];
  const find = (name: string, sign: number): number => {
    const sided = segments.findIndex((s) => s.definition.name === name && s.sign === sign);
    return sided >= 0 ? sided : segments.findIndex((s) => s.definition.name === name);
  };
  for (const part of definition.segments) {
    const sides = part.isMirrored ? ([['Left', 1], ['Right', -1]] as const) : ([['', 1]] as const);
    for (const [suffix, sign] of sides) {
      const parent = part.parent ? find(part.parent, sign) : -1;
      if (part.parent && parent < 0) throw new Error(`${part.name}: parent ${part.parent} must come first`);
      segments.push({ id: `${part.name}${suffix}`, parent, sign, definition: part });
    }
  }
  return segments;
}

/** the definition resized: `size` as a whole, `legs` and `trunk` in length only */
export function resize(definition: SkeletonDefinition, { size, legs, trunk, neck = 1 }: Proportions): SkeletonDefinition {
  const stretch = { trunk, neck, leg: legs, head: 1, tail: 1 };
  return {
    rootHeight: definition.rootHeight * size * legs,
    segments: definition.segments.map((segment) => ({
      ...segment,
      offset: [segment.offset[0] * size, segment.offset[1] * size, segment.offset[2] * size],
      length: segment.length * size * stretch[segment.part],
      thickness: [segment.thickness[0] * size, segment.thickness[1] * size],
      mass: segment.mass * size ** 3 * stretch[segment.part],
    })),
  };
}

const clamp = (value: number, range: Range | undefined): number =>
  range ? MathUtils.clamp(value, range[0], range[1]) : 0;

/** rotation that lays the segment axis (y) along its elevation, swung out to the side `sign` by its splay */
const rest = ({ direction, splay = 0 }: SegmentDefinition, sign: number) => {
  const elevated = new Quaternion().setFromAxisAngle(LATERAL, (90 - direction) * RADIANS);
  if (!splay) return elevated;
  const along = new Vector3(0, 1, 0).applyQuaternion(elevated);
  const axis = along.cross(new Vector3(sign, 0, 0)).normalize();
  return new Quaternion().setFromAxisAngle(axis, splay * RADIANS).multiply(elevated);
};

/** Poses every segment, angles held inside the joint ranges. The root joint sits at `origin`, turned by `heading`. */
export function computePose(
  segments: readonly Segment[],
  angles: JointAngles,
  origin: Vector3,
  heading = new Quaternion(),
  /** with `only`, every other segment keeps its place from `base` */
  base: readonly SegmentPose[] = [],
  only?: ReadonlySet<number | undefined>,
): SegmentPose[] {
  const poses: SegmentPose[] = [];
  for (const [index, { id, parent, sign, definition }] of segments.entries()) {
    if (only && !only.has(index)) {
      poses.push(base[index]!);
      continue;
    }
    const joint = definition.joint;
    const set = angles[id] ?? angles[definition.name];
    const turn = new Quaternion().setFromEuler(
      new Euler(
        clamp(set?.bend ?? 0, joint?.bend) * RADIANS,
        clamp(set?.twist ?? 0, joint?.twist) * RADIANS * sign,
        clamp(set?.side ?? 0, joint?.side) * RADIANS * sign,
        'XZY',
      ),
    );
    const own = rest(definition, sign);
    const offset = new Vector3(definition.offset[0] * sign, definition.offset[1], definition.offset[2]);
    let start: Vector3;
    let orientation: Quaternion;
    if (parent < 0) {
      start = offset.applyQuaternion(heading).add(origin);
      orientation = heading.clone().multiply(own).multiply(turn);
    } else {
      const base = poses[parent]!;
      const above = segments[parent]!.definition;
      const unrest = rest(above, segments[parent]!.sign).invert();
      start = offset.applyQuaternion(unrest).applyQuaternion(base.orientation);
      start.add(base.start).addScaledVector(new Vector3(0, above.length * definition.at, 0).applyQuaternion(base.orientation), 1);
      orientation = base.orientation.clone().multiply(unrest.multiply(own)).multiply(turn);
    }
    const along = new Vector3(0, 1, 0).applyQuaternion(orientation);
    start.addScaledVector(along, clamp(set?.slide ?? 0, joint?.slide));
    poses.push({ start, orientation, end: start.clone().addScaledVector(along, definition.length) });
  }
  return poses;
}

const isPaw = ({ definition }: Segment) => definition.name === 'frontToes' || definition.name === 'hindToes';

/** height of the lowest point of each segment's surface */
const bottom = (pose: SegmentPose, { definition }: Segment) =>
  Math.min(pose.start.y - definition.thickness[0], pose.end.y - definition.thickness[1]);

/**
 * Pitch of the whole body, radians, that brings front and hind paws to one height, legs at rest and the trunk as posed:
 * proportions and a bent back would otherwise lift one pair off the ground. Posed legs do not tip the body.
 */
export function levelPitch(segments: readonly Segment[], angles: JointAngles = {}): number {
  const trunk = Object.fromEntries(
    segments.filter((s) => s.definition.part === 'trunk').map((s) => [s.definition.name, angles[s.definition.name]]),
  );
  let pitch = 0;
  // turning moves the paws a little along the ground as well: a second round settles it
  for (let round = 0; round < 3; round++) {
    const poses = computePose(segments, trunk, new Vector3(), new Quaternion().setFromAxisAngle(LATERAL, pitch));
    const paw = (name: string) => {
      const i = segments.findIndex((s) => s.definition.name === name);
      return { height: bottom(poses[i]!, segments[i]!), ahead: poses[i]!.start.z };
    };
    const front = paw('frontToes');
    const hind = paw('hindToes');
    pitch += Math.atan2(front.height - hind.height, front.ahead - hind.ahead);
  }
  return pitch;
}

/** how far the pose has to move up so its lowest paw stands on the ground */
export function measureGroundOffset(
  segments: readonly Segment[],
  poses: readonly SegmentPose[],
  groundAt: (x: number, z: number) => number,
): number {
  return Math.max(
    ...segments.flatMap((segment, i) =>
      isPaw(segment) ? [groundAt(poses[i]!.start.x, poses[i]!.start.z) - bottom(poses[i]!, segment)] : [],
    ),
  );
}
