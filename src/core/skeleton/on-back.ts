/** A standing skeleton animal or humanoid laid on its back, to try getting up from. */
import { Quaternion, Vector3 } from 'three';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** how steeply its trunk rises for it to be tipped over backward rather than rolled over */
const UPRIGHT = 0.5;
/** meters it is let fall from */
const DROP = 0.05;

export function layOnBack(segments: readonly Segment[], standing: readonly SegmentPose[], heading: number, ground: number): SegmentPose[] {
  const hips = standing[segments.findIndex((s) => s.id === 'pelvis')]!.start;
  const shoulders = standing[segments.findIndex((s) => s.id === 'chest')]!.end;
  const spine = shoulders.clone().sub(hips).normalize();
  const turn = spine.y > UPRIGHT
    ? new Quaternion().setFromUnitVectors(spine, new Vector3(-Math.sin(heading), 0, -Math.cos(heading)))
    : new Quaternion().setFromAxisAngle(spine.clone().setY(0).normalize(), Math.PI);
  const middle = hips.clone().add(shoulders).multiplyScalar(0.5);
  const around = (point: Vector3) => point.clone().sub(middle).applyQuaternion(turn).add(middle);
  const poses = standing.map(({ start, end, orientation }) => ({
    start: around(start), end: around(end), orientation: turn.clone().multiply(orientation),
  }));
  const lowest = Math.min(...poses.flatMap(({ start, end }, i) => {
    const [near, far] = segments[i]!.definition.thickness;
    return [start.y - near, end.y - far];
  }));
  for (const { start, end } of poses) {
    start.y += ground + DROP - lowest;
    end.y += ground + DROP - lowest;
  }
  return poses;
}
