/**
 * The backpack off the back and on again: a mount takes it round the side to the right hand, which hangs as it does;
 * from there it hangs in the hand. See `docs/SLOTS.md`.
 */
import { Quaternion, Vector3 } from 'three';
import type { Backpack } from '../../shared/backpack';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';
import { createBackFrame } from './back-frame';
import type { Handle } from './draw';
import type { Place } from './slots';

/** how fast the mount goes, meters and radians per second */
const MOUNT_RATE = 1.3;
const MOUNT_TURN = 7;
/** how far out to the side the mount goes round the body, meters */
const AROUND = 0.35;
/** how far the chest may lean for the pack to be taken off: the cosine of it */
const UPRIGHT = 0.8;

/** how the right hand takes a lying pack: from above. Space: the middle of the pack, level */
export const packHandle = ({ shell }: Backpack): Handle => ({
  grips: { main: { wrist: [0, shell.size[1] / 2 + 0.04, 0], fingers: [0, -1, 0], palm: [1, 0, 0], curl: { fingers: 70, index: 70, thumb: 30 } } },
});

export type PackPhase = 'worn' | 'off' | 'held' | 'on' | 'loose';

export function createPackCarry(segments: readonly Segment[], { shell }: Backpack) {
  const back = createBackFrame(segments);
  const find = (id: string): number => segments.findIndex((segment) => segment.id === id);
  const [chest, pelvis, right, left, hand] = ['chest', 'pelvis', 'upperArmRight', 'upperArmLeft', 'metacarpusRight'].map(find) as [number, number, number, number, number];
  /** of the pack, from its origin to its top, where it is carried by */
  const handle = new Vector3(0, shell.at[1] + shell.size[1] / 2, shell.at[2]);

  /** hanging, its inner side just clear of the hand */
  const clear = shell.size[2] / 2 + 0.005;
  let phase: PackPhase = 'worn';
  let isWanted = false;
  /** on the mount, in body space from the hips, and the stop of its way it heads for: 0 on the back, 2 at the hand */
  const moving = { position: new Vector3(), turn: new Quaternion(), step: 0 };
  const place: Place = { position: new Vector3(), turn: new Quaternion() };

  return {
    place,
    get phase() {
      return phase;
    },
    /** takes it into the hand, or back onto the back */
    toggle(): void {
      if (phase !== 'loose') isWanted = !isWanted;
    },
    stow(): void {
      isWanted = false;
    },
    /** it is let go of where it is, if it is off the back */
    drop(): boolean {
      if (phase === 'worn' || phase === 'loose') return false;
      phase = 'loose';
      isWanted = false;
      return true;
    },
    /** the hand has picked it up */
    grab(): void {
      phase = 'held';
      isWanted = false;
    },
    /** `seconds` on; `isFree`: the right hand has nothing else to do */
    update(poses: readonly SegmentPose[], seconds: number, isFree: boolean): void {
      if (phase === 'loose') return;
      const across = new Vector3().subVectors(poses[left]!.start, poses[right]!.start).setY(0).normalize();
      const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-across.z, across.x));
      const { start, end } = poses[chest]!;
      const isUpright = new Vector3().subVectors(end, start).normalize().y > UPRIGHT;
      const matrix = back(poses);
      const worn: Place = { position: new Vector3().setFromMatrixPosition(matrix), turn: new Quaternion().setFromRotationMatrix(matrix) };
      const outward = across.clone().negate();
      // flat against the side of the leg, its handle in the hand
      const turn = yaw.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2));
      const held: Place = { turn, position: poses[hand]!.end.clone().addScaledVector(outward, clear).sub(handle.clone().applyQuaternion(turn)) };
      const isOut = isWanted && isUpright;
      if (phase === 'held' && isOut) {
        place.position.copy(held.position);
        place.turn.copy(held.turn);
        return;
      }
      const inverse = yaw.clone().invert();
      const hips = poses[pelvis]!.start;
      const local = ({ position, turn: own }: Place) => ({ position: position.clone().sub(hips).applyQuaternion(inverse), turn: inverse.clone().multiply(own) });
      if (phase === 'worn') {
        place.position.copy(worn.position);
        place.turn.copy(worn.turn);
        if (!isOut || !isFree) return;
        Object.assign(moving, local(worn), { step: 1 });
        phase = 'off';
      } else if (phase === 'held') {
        Object.assign(moving, local(place), { step: 1 });
        phase = 'on';
      } else if (phase === 'off' && !isOut) {
        phase = 'on';
        moving.step = Math.max(0, moving.step - 1);
      } else if (phase === 'on' && isOut) {
        phase = 'off';
        moving.step = Math.min(2, moving.step + 1);
      }
      const beside: Place = { position: worn.position.clone().addScaledVector(outward, AROUND), turn: held.turn };
      const goal = local([worn, beside, held][moving.step]!);
      moving.position.add(goal.position.clone().sub(moving.position).clampLength(0, MOUNT_RATE * seconds));
      moving.turn.rotateTowards(goal.turn, MOUNT_TURN * seconds);
      place.position.copy(moving.position).applyQuaternion(yaw).add(hips);
      place.turn.copy(yaw).multiply(moving.turn);
      if (moving.position.distanceTo(goal.position) > 1e-3 || moving.turn.angleTo(goal.turn) > 1e-2) return;
      if (phase === 'off') {
        if (moving.step < 2) moving.step++;
        else phase = 'held';
      } else if (moving.step > 0) moving.step--;
      else phase = 'worn';
    },
  };
}
