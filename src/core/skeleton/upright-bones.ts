/** Which segments of the skeleton make its legs and arms, its measures standing, and where its feet rest. */
import { Vector3 } from 'three';
import type { SkeletonDefinition } from '../../shared/skeleton/skeleton-definition';
import type { FootDefinition } from './footwork';
import { computePose, measureGroundOffset, type Segment } from './skeleton';
import { SIDES } from './upright-shared';

/** share of the leg's length the footwork may stretch to: rocking onto ball and heel adds to it */
const REACH = 1.15;

export type UprightBones = ReturnType<typeof readBones>;

export function readBones(definition: SkeletonDefinition, segments: readonly Segment[]) {
  const at = (id: string) => segments.findIndex((s) => s.id === id);
  const restPose = computePose(segments, {}, new Vector3(0, definition.rootHeight, 0));
  const lift = measureGroundOffset(segments, restPose, () => 0);
  const legs = SIDES.map((side) => ({
    thigh: at(`thigh${side}`), shank: at(`shank${side}`), meta: at(`metatarsus${side}`), toes: at(`hindToes${side}`),
  }));
  const lengthOf = (i: number) => segments[i]!.definition.length;
  /** of the hip joints over the ground, standing */
  const height = restPose[legs[0]!.thigh]!.start.y + lift;
  /** from the ankle to the ball of the foot as it stands flat, in body space */
  const arch = restPose[legs[0]!.meta]!.end.clone().sub(restPose[legs[0]!.meta]!.start);
  const radius = segments[legs[0]!.toes]!.definition.thickness[0];

  const feet = legs.map(({ thigh, shank, meta, toes }, i): FootDefinition => {
    const toe = restPose[toes]!.start;
    return {
      isFront: false,
      side: i === 0 ? 1 : -1,
      rest: { x: toe.x, z: toe.z, height: radius },
      mount: new Vector3(restPose[thigh]!.start.x, 0, 0),
      length: (lengthOf(thigh) + lengthOf(shank) + lengthOf(meta)) * REACH,
    };
  });
  const arms = SIDES.map((name) => ({
    blade: at(`shoulderBlade${name}`), upper: at(`upperArm${name}`), lower: at(`forearm${name}`), meta: at(`metacarpus${name}`), toes: at(`frontToes${name}`),
  }));
  return { legs, arms, lengthOf, height, arch, radius, feet };
}
