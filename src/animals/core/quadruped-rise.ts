/** How a four legged animal gets up: it rolls onto its belly, paws under it, and pushes itself up to stand. */
import { Vector3 } from 'three';
import { createRise } from '../../core/rise';
import { bendLeg, lay } from './limbs';
import type { Segment, SegmentPose } from './skeleton';

/** seconds to roll onto the belly and to push up from there, of a big animal */
const ROLL = 0.8;
const PUSH = 0.7;
/** legs: thigh or upper arm, and the bone below */
const LEGS = [['upperArm', 'forearm'], ['thigh', 'shank']] as const;

/** the standing pose let down until the trunk rests on the ground, the paws where they stand */
export function lieOnBelly(segments: readonly Segment[], standing: readonly SegmentPose[], ground: number): SegmentPose[] {
  const trunk = segments.flatMap(({ definition: { part, thickness } }, i) =>
    part === 'trunk' ? [standing[i]!.start.y - thickness[0] - ground, standing[i]!.end.y - thickness[1] - ground] : []);
  const drop = Math.max(0, Math.min(...trunk));
  const lowered = (point: Vector3) => point.clone().setY(point.y - drop);
  const poses = standing.map(({ start, end, orientation }) => ({ start: lowered(start), end: lowered(end), orientation }));
  const find = (id: string) => segments.findIndex((s) => s.id === id);
  const along = standing[find('chest')]!.end.clone().sub(standing[find('pelvis')]!.start).setY(0).normalize();
  for (const side of ['Left', 'Right']) {
    for (const [upperName, lowerName] of LEGS) {
      const [upper, lower] = [find(`${upperName}${side}`), find(`${lowerName}${side}`)];
      const hip = poses[upper]!.start;
      const [first, second] = [segments[upper]!.definition.length, segments[lower]!.definition.length];
      // wrist or hock and all below stay where they stand, the elbow or knee on the side it was
      const target = standing[lower]!.end;
      const pole = standing[upper]!.end.clone().sub(standing[upper]!.start.clone().lerp(standing[lower]!.end, 0.5));
      // out to its side and up, as far as it takes for the elbow or knee not to go into the floor
      const out = hip.clone().sub(poses[find('pelvis')]!.start).setY(0);
      out.addScaledVector(along, -out.dot(along)).normalize().setY(0.5).normalize();
      const floor = ground + segments[lower]!.definition.thickness[0];
      let [knee, reached] = bendLeg(hip, target, pole.clone(), first, second);
      for (let share = 0.25; knee.y < floor && share <= 1; share += 0.25) {
        [knee, reached] = bendLeg(hip, target, pole.clone().normalize().lerp(out, share), first, second);
      }
      poses[upper] = lay(poses[upper]!, hip, knee);
      poses[lower] = lay(poses[lower]!, knee, reached);
      // what hangs below follows the end of the leg
      const move = reached.clone().sub(target);
      segments.forEach((segment, i) => {
        let at = segment.parent;
        while (at >= 0 && at !== lower) at = segments[at]!.parent;
        if (at !== lower) return;
        const { start, end, orientation } = standing[i]!;
        poses[i] = { start: start.clone().add(move), end: end.clone().add(move), orientation };
      });
    }
  }
  // the tail lies out along the floor rather than going into it
  segments.forEach(({ parent, definition: { part, length, thickness } }, i) => {
    if (part !== 'tail') return;
    const start = poses[parent]!.end.clone();
    const end = poses[i]!.end.clone().sub(poses[i]!.start).add(start);
    end.y = Math.max(end.y, ground + thickness[1]);
    poses[i] = lay(poses[i]!, start, end.sub(start).setLength(length).add(start));
  });
  return poses;
}

export interface QuadrupedRiseOptions {
  segments: readonly Segment[];
  lying: readonly SegmentPose[];
  /** as the movement stands where it gets up */
  standing: readonly SegmentPose[];
  ground: number;
  /** size against a big animal: a small one is quicker */
  scale?: number;
}

export function createQuadrupedRise({ segments, lying, standing, ground, scale = 1 }: QuadrupedRiseOptions) {
  const pace = Math.sqrt(scale);
  return createRise({
    segments: segments.map(({ parent, definition: { length, thickness } }) => ({ parent, length, thickness })),
    from: lying,
    keys: [
      { poses: lieOnBelly(segments, standing, ground), duration: ROLL * pace },
      { poses: standing, duration: PUSH * pace },
    ],
    ground,
  });
}

/** where an animal lying like this would stand up: the middle of its trunk, facing as its trunk lies */
export function findStand(segments: readonly Segment[], lying: readonly SegmentPose[]): { position: Vector3; heading: number } {
  const [hips, shoulders] = [lying[segments.findIndex((s) => s.id === 'pelvis')]!.start, lying[segments.findIndex((s) => s.id === 'chest')]!.end];
  return {
    position: hips.clone().add(shoulders).multiplyScalar(0.5),
    heading: Math.atan2(shoulders.x - hips.x, shoulders.z - hips.z),
  };
}
