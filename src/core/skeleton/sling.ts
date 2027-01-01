/** Where a long weapon hangs on its sling: across the back, the barrel down, moving with the chest. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { holdableShapes } from '../../shared/holdable-shape';
import type { Holdable } from '../../shared/holdable';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** meters behind the middle of the chest it lies, and the radians it runs across */
const BEHIND = 0.22;
const ACROSS = 0.5;

export function createSling(segments: readonly Segment[], holdable: Holdable) {
  const find = (id: string): number => segments.findIndex((segment) => segment.id === id);
  const [chest, right, left] = ['chest', 'upperArmRight', 'upperArmLeft'].map(find) as [number, number, number];
  const boxes = holdableShapes(holdable);
  const ends = (axis: 1 | 2): number => {
    const all = boxes.flatMap(({ at, size }) => [at[axis] - size[axis] / 2, at[axis] + size[axis] / 2]);
    return (Math.min(...all) + Math.max(...all)) / 2;
  };
  const middle = new Vector3(0, ends(1), ends(2));
  const up = new Vector3();
  const side = new Vector3();
  const back = new Vector3();
  const along = new Vector3();
  const matrix = new Matrix4();
  const position = new Vector3();
  const turn = new Quaternion();
  return (poses: readonly SegmentPose[]): { position: Vector3; turn: Quaternion } => {
    const { start, end } = poses[chest]!;
    up.subVectors(end, start).normalize();
    side.subVectors(poses[right]!.start, poses[left]!.start).addScaledVector(up, -side.dot(up)).normalize();
    back.crossVectors(side, up);
    along.copy(up).multiplyScalar(-Math.cos(ACROSS)).addScaledVector(side, -Math.sin(ACROSS));
    matrix.makeBasis(back, new Vector3().crossVectors(along, back), along);
    turn.setFromRotationMatrix(matrix);
    position.addVectors(start, end).multiplyScalar(0.5).addScaledVector(back, BEHIND).sub(middle.clone().applyQuaternion(turn));
    return { position, turn };
  };
}
