/**
 * How one on two legs gets up. From its belly it pushes itself onto hands and knees, from its back it sits up; then
 * both go through a squat to standing. The poses in between are joint angles, set down on the ground.
 */
import { Quaternion, Vector3 } from 'three';
import { createRise } from '../../core/rise';
import { computePose, type JointAngles, type Segment, type SegmentPose } from './skeleton';

interface Stance {
  /** of the pelvis, degrees, positive tips it forward */
  pitch: number;
  angles: JointAngles;
  /** seconds from the pose before */
  duration: number;
}

const limbs = (arms: number, elbows: number, thighs: number, knees: number): JointAngles => ({
  upperArm: { bend: arms },
  forearm: { bend: elbows },
  thigh: { bend: thighs },
  shank: { bend: knees },
});

/** face down: the hands under the shoulders, then up onto hands and knees */
const FRONT: readonly Stance[] = [
  { pitch: 85, angles: limbs(-45, -120, -10, 30), duration: 0.6 },
  { pitch: 75, angles: limbs(-75, -10, -85, 100), duration: 0.7 },
];
/** on its back: sits up, the hands behind it */
const BACK: readonly Stance[] = [
  { pitch: -60, angles: limbs(35, -20, -60, 60), duration: 0.6 },
  { pitch: 0, angles: limbs(20, -10, -105, 115), duration: 0.7 },
];
const SQUAT: Stance = { pitch: 35, angles: limbs(-40, -30, -110, 130), duration: 0.6 };
const STAND = 0.6;
const LATERAL = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const DEGREES = Math.PI / 180;

const find = (segments: readonly Segment[], id: string) => segments.findIndex((s) => s.id === id);

const isFaceDown = (segments: readonly Segment[], lying: readonly SegmentPose[]): boolean =>
  new Vector3(0, 0, 1).applyQuaternion(lying[find(segments, 'chest')]!.orientation).y < 0;

/** where one lying like this stands up, facing its head from the belly and its feet from the back */
export function findUprightStand(segments: readonly Segment[], lying: readonly SegmentPose[]): { position: Vector3; heading: number } {
  const [hips, shoulders] = [lying[find(segments, 'pelvis')]!.start, lying[find(segments, 'chest')]!.end];
  const sign = isFaceDown(segments, lying) ? 1 : -1;
  return {
    position: hips.clone().add(shoulders).multiplyScalar(0.5),
    heading: Math.atan2(sign * (shoulders.x - hips.x), sign * (shoulders.z - hips.z)),
  };
}

export interface UprightRiseOptions {
  segments: readonly Segment[];
  lying: readonly SegmentPose[];
  standing: readonly SegmentPose[];
  ground: number;
}

export function createUprightRise({ segments, lying, standing, ground }: UprightRiseOptions) {
  const { position, heading } = findUprightStand(segments, lying);
  const turned = new Quaternion().setFromAxisAngle(UP, heading);
  const stances = [...(isFaceDown(segments, lying) ? FRONT : BACK), SQUAT];
  const keys = stances.map(({ pitch, angles, duration }) => {
    const orientation = turned.clone().multiply(new Quaternion().setFromAxisAngle(LATERAL, pitch * DEGREES));
    const poses = computePose(segments, angles, position.clone().setY(ground), orientation);
    const lowest = Math.min(...poses.flatMap(({ start, end }, i) => {
      const [near, far] = segments[i]!.definition.thickness;
      return [start.y - near, end.y - far];
    }));
    for (const { start, end } of poses) {
      start.y += ground - lowest;
      end.y += ground - lowest;
    }
    return { poses, duration };
  });
  return createRise({
    segments: segments.map(({ parent, definition: { length, thickness } }) => ({ parent, length, thickness })),
    from: lying,
    keys: [...keys, { poses: standing, duration: STAND }],
    ground,
  });
}
