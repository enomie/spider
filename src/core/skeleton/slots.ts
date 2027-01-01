/** Where a weapon kept on the body lies: on the thigh or across the back, moving with the bone it is on. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { holdableShapes } from '../../shared/holdable-shape';
import type { Holdable, SlotName } from '../../shared/holdable';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** meters outward of the middle of the thigh */
const BESIDE = 0.11;
/** per back slot: meters behind the middle of the chest, and the radians it runs across, the second crossing the first */
const BACK = { back: { behind: 0.22, across: 1 }, backCross: { behind: 0.31, across: -0.5 } } as const;

export function createSlots(segments: readonly Segment[]) {
  const find = (id: string): number => segments.findIndex((segment) => segment.id === id);
  const [chest, right, left, thigh] = ['chest', 'upperArmRight', 'upperArmLeft', 'thighRight'].map(find) as [number, number, number, number];

  /** the middle of what is drawn of it, seen from the side */
  const middleOf = (holdable: Holdable): Vector3 => {
    const boxes = holdableShapes(holdable);
    const middle = (axis: 1 | 2): number => {
      const ends = boxes.flatMap(({ at, size }) => [at[axis] - size[axis] / 2, at[axis] + size[axis] / 2]);
      return (Math.min(...ends) + Math.max(...ends)) / 2;
    };
    return new Vector3(0, middle(1), middle(2));
  };

  return (slot: SlotName, holdable: Holdable, poses: readonly SegmentPose[]): { position: Vector3; turn: Quaternion } => {
    const across = new Vector3().subVectors(poses[right]!.start, poses[left]!.start).normalize();
    const up = new Vector3().subVectors(poses[chest]!.end, poses[chest]!.start).normalize();
    const back = new Vector3().crossVectors(across, up).normalize();
    /** weapon space: x its flat side, z along the barrel */
    const lie = (along: Vector3, out: Vector3, at: Vector3) => {
      out.addScaledVector(along, -out.dot(along)).normalize();
      const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(out, new Vector3().crossVectors(along, out), along));
      return { turn, position: at.sub(middleOf(holdable).applyQuaternion(turn)) };
    };
    if (slot === 'thigh') {
      const { start, end } = poses[thigh]!;
      const at = new Vector3().addVectors(start, end).multiplyScalar(0.5).addScaledVector(across, BESIDE);
      return lie(new Vector3().subVectors(end, start).normalize(), across.clone().negate(), at);
    }
    const { behind, across: slant } = BACK[slot];
    const along = up.clone().multiplyScalar(-Math.cos(slant)).addScaledVector(across, -Math.sin(slant)).normalize();
    const { start, end } = poses[chest]!;
    return lie(along, back.clone().multiplyScalar(slot === 'back' ? 1 : -1), new Vector3().addVectors(start, end).multiplyScalar(0.5).addScaledVector(back, behind));
  };
}
