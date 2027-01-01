/** Where a weapon kept on the body lies: on the thigh or across the back, moving with the bone it is on. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { holdableShapes } from '../../shared/holdable-shape';
import type { Holdable, SlotName } from '../../shared/holdable';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** meters outward of the middle of the thigh */
const BESIDE = 0.11;
/**
 * The back slots, upright, the barrel down, one on each side of the backpack: meters out to the right of the spine,
 * behind the middle of the chest, and above it for the weapon's origin.
 */
const BACK = { backLeft: { side: -0.17, behind: 0.2, up: -0.05 }, backRight: { side: 0.17, behind: 0.2, up: -0.05 } } as const;

/**
 * Where a back mount holds its weapon out for the hand: level over the shoulder of its side, barrel ahead. Meters
 * outward of the shoulder joint and above it, and how far ahead of it the main grip is.
 */
const OFFERED = { out: 0.03, up: 0.14, grip: 0.05 } as const;
/** how far further out it goes on the way, so that the barrel swings round beside the body */
const AROUND = 0.2;

/** the back slots, the one filled first first */
const BACK_SLOTS: readonly SlotName[] = ['backRight', 'backLeft'];

/** the slot a weapon at home in `home` goes to, `taken` holding others: its own kind, on the back either one */
export const freeSlot = (home: SlotName, taken: readonly SlotName[]): SlotName =>
  home === 'thigh' ? home : (BACK_SLOTS.find((slot) => !taken.includes(slot)) ?? home);

/** what the key of `slot` takes out: the weapon kept there that is not lying somewhere */
export const weaponIn = <Name>(slot: SlotName, kept: ReadonlyMap<Name, SlotName>, lost: ReadonlySet<Name>): Name | undefined =>
  [...kept].find(([name, own]) => own === slot && !lost.has(name))?.[0];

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

  const lieIn = (slot: SlotName, holdable: Holdable, poses: readonly SegmentPose[]): Place => {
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
    const { side, behind, up: above } = BACK[slot];
    const { start, end } = poses[chest]!;
    const along = up.clone().negate();
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(back, along), back, along));
    // its top faces out, so that it lies flat against the back, each in its own half
    const position = new Vector3().addVectors(start, end).multiplyScalar(0.5)
      .addScaledVector(across, side).addScaledVector(back, behind).addScaledVector(up, above);
    return { turn, position };
  };

  /** the way a back mount takes its weapon from the slot to the shoulder, the body facing `yaw`; empty on the thigh */
  const way = (slot: SlotName, holdable: Holdable, poses: readonly SegmentPose[], yaw: Quaternion): Place[] => {
    if (slot === 'thigh') return [];
    const isLeft = slot === 'backLeft';
    const outward = new Vector3(isLeft ? 1 : -1, 0, 0).applyQuaternion(yaw);
    const ahead = new Vector3(0, 0, 1).applyQuaternion(yaw);
    const shoulder = poses[isLeft ? left : right]!.start;
    const grip = new Vector3(...holdable.grips.main.wrist).applyQuaternion(yaw);
    const offered = shoulder.clone().addScaledVector(outward, OFFERED.out).add(new Vector3(0, OFFERED.up, 0))
      .addScaledVector(ahead, OFFERED.grip - grip.dot(ahead));
    const kept = lieIn(slot, holdable, poses);
    // out there it turns about its barrel, top sideways, before the barrel swings up
    const rolled = kept.turn.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2));
    return [
      kept,
      { position: kept.position.clone().addScaledVector(outward, AROUND), turn: rolled },
      { position: offered.clone().addScaledVector(outward, AROUND), turn: yaw.clone() },
      { position: offered, turn: yaw.clone() },
    ];
  };

  return Object.assign(lieIn, { way });
}

export interface Place {
  position: Vector3;
  turn: Quaternion;
}
