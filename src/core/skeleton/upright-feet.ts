/** Where each foot of the upright walker is as it rocks from heel to ball. */
import { Quaternion, Vector3 } from 'three';
import type { createFootwork } from './footwork';
import type { UprightState } from './upright-state';
import { WORLD_UP } from '../math';

const LATERAL = new Vector3(1, 0, 0);
/** from the ball of the foot back to where the heel strikes, meters */
export const HEEL = 0.17;

export function createRockedFeet(footwork: ReturnType<typeof createFootwork>, state: UprightState, arch: Vector3) {
  const turn = new Quaternion();
  const pitch = new Quaternion();
  const yaw = new Quaternion();
  /** ankle, ball and the way the toes point of one foot, rocked about its ball or its heel */
  const footOf = (i: number): { ankle: Vector3; ball: Vector3; toward: Vector3 } => {
    const { heading: way, roll, normal: lie } = state.soles[i]!;
    // the sole lies on its surface
    turn.setFromUnitVectors(WORLD_UP, lie).multiply(yaw.setFromAxisAngle(WORLD_UP, way));
    pitch.setFromAxisAngle(LATERAL, roll);
    const toward = new Vector3(0, 0, 1).applyQuaternion(turn);
    const ball = footwork.feet[i]!.point.clone();
    if (roll < 0) {
      const heel = ball.clone().addScaledVector(toward, -HEEL);
      ball.copy(heel).add(new Vector3(0, 0, HEEL).applyQuaternion(pitch).applyQuaternion(turn));
      toward.set(0, 0, 1).applyQuaternion(pitch).applyQuaternion(turn);
    }
    const ankle = ball.clone().sub(arch.clone().applyQuaternion(pitch).applyQuaternion(turn));
    return { ankle, ball, toward };
  };

  return footOf;
}
