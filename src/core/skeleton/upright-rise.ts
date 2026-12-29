/**
 * How one on two legs gets up: it pushes itself onto hands and knees, then goes through a squat to standing. Only from
 * its back does it turn over onto its belly first. The poses in between are joint angles, set down on the ground.
 */
import { Quaternion, Vector3 } from 'three';
import { isOnBack } from '../posture';
import { createRise } from '../rise';
import { findStand, toRiseSegments } from './stand';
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
/** flat on its front, the arms by its sides: what one on its back turns over to, through its side */
const PRONE: Stance = { pitch: 90, angles: {}, duration: 0.5 };
const SQUAT: Stance = { pitch: 35, angles: limbs(-40, -30, -110, 130), duration: 0.6 };
const STAND = 0.6;
const LATERAL = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const BACKWARD = new Vector3(0, 0, -1);
const DEGREES = Math.PI / 180;

const find = (segments: readonly Segment[], id: string) => segments.findIndex((s) => s.id === id);

export interface UprightRiseOptions {
  segments: readonly Segment[];
  lying: readonly SegmentPose[];
  standing: readonly SegmentPose[];
  ground: number;
}

export function createUprightRise({ segments, lying, standing, ground }: UprightRiseOptions) {
  const { position, heading } = findStand(segments, lying);
  const turned = new Quaternion().setFromAxisAngle(UP, heading);
  const lies = lying[find(segments, 'chest')]!.orientation;
  const isTurningOver = isOnBack(BACKWARD.clone().applyQuaternion(lies).y);
  // over the side that is already lower
  const side = new Vector3(1, 0, 0).applyQuaternion(lies).y > 0 ? 1 : -1;
  const turning: (Stance & { roll?: number })[] = isTurningOver ? [{ ...PRONE, roll: side * 90 }, PRONE] : [];
  const keys = [...turning, ...FRONT, SQUAT].map(({ pitch, angles, duration, roll = 0 }: Stance & { roll?: number }) => {
    const orientation = turned
      .clone()
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, pitch * DEGREES))
      // about its own length
      .multiply(new Quaternion().setFromAxisAngle(UP, roll * DEGREES));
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
    segments: toRiseSegments(segments),
    from: lying,
    keys: [...keys, { poses: standing, duration: STAND }],
    ground,
  });
}
