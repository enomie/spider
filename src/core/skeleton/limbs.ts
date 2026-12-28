/** What any limb of a skeleton is posed with: laying a bone, bending two of them to a target and swinging them calmly. */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { SegmentPose } from './skeleton';

/** fastest an upper bone of a leg swings, radians per second: a folded leg would whip around */
const BONE_SWING = 24;

/** lays a skeleton segment from `start` to `end`, keeping its turn about itself */
export const lay = (pose: SegmentPose, start: Vector3, end: Vector3): SegmentPose => {
  const along = new Vector3(0, 1, 0).applyQuaternion(pose.orientation);
  const turn = new Quaternion().setFromUnitVectors(along, new Vector3().subVectors(end, start).normalize());
  return { start: start.clone(), end: end.clone(), orientation: turn.multiply(pose.orientation) };
};

/**
 * Knee and hock of a leg from `hip` toward `target` with bones of `first` and `second` length, the knee on the side
 * `elbow` points to.
 */
export const bendLeg = (hip: Vector3, target: Vector3, elbow: Vector3, first: number, second: number): [Vector3, Vector3] => {
  const way = target.clone().sub(hip);
  const distance = MathUtils.clamp(way.length(), Math.abs(first - second) + 1e-3, (first + second) * 0.999);
  way.normalize();
  const out = elbow.addScaledVector(way, -elbow.dot(way)).normalize();
  const along = (first ** 2 - second ** 2 + distance ** 2) / (2 * distance);
  const knee = hip.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, first ** 2 - along ** 2)));
  return [knee, hip.clone().addScaledVector(way, distance)];
};

/**
 * Swings the bones of a limb on without whipping around. `held` is where one pointed last, in the space of `frame`;
 * it moves on toward the world direction `bone` over `seconds`, and that is returned in the world.
 */
export function createBoneSwing() {
  const inverse = new Quaternion();
  const easing = new Quaternion();
  return (held: Vector3, bone: Vector3, frame: Quaternion, seconds: number): Vector3 => {
    const aim = bone.applyQuaternion(inverse.copy(frame).invert()).normalize();
    const angle = held.lengthSq() > 0 ? held.angleTo(aim) : 0;
    const most = BONE_SWING * seconds;
    if (angle > most) held.applyQuaternion(easing.setFromUnitVectors(held, aim).slerp(new Quaternion(), 1 - most / angle));
    else held.copy(aim);
    return held.clone().applyQuaternion(frame);
  };
}
