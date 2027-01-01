/** The back mount: a plate on each side of the back and an arm from it to the weapon it holds. */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Segment, SegmentPose } from '../shared/skeleton/segment-types';

/** meters: the plate out from the spine and behind the chest, and how thick the arm is */
const PLATE = { side: 0.09, behind: 0.17, size: [0.08, 0.2, 0.04] } as const;
const ARM = 0.035;

export function createMountView(segments: readonly Segment[]) {
  const [chest, left, right] = ['chest', 'upperArmLeft', 'upperArmRight'].map((id) => segments.findIndex((segment) => segment.id === id)) as [number, number, number];
  const root = new Group();
  const material = new MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.5, metalness: 0.6 });
  const plate = new BoxGeometry(...PLATE.size);
  const rod = new BoxGeometry(ARM, ARM, 1);
  const sides = [1, -1].map((sign) => {
    const base = new Mesh(plate, material);
    const arm = new Mesh(rod, material);
    base.castShadow = arm.castShadow = true;
    root.add(base, arm);
    return { sign, base, arm };
  });
  return {
    root,
    /** `held` is where the weapon of the left mount and of the right one is, null for an arm with nothing */
    update(poses: readonly SegmentPose[], held: readonly (Vector3 | null)[]): void {
      const across = new Vector3().subVectors(poses[left]!.start, poses[right]!.start).normalize();
      const { start, end } = poses[chest]!;
      const up = new Vector3().subVectors(end, start).normalize();
      const back = new Vector3().crossVectors(up, across).normalize();
      const middle = new Vector3().addVectors(start, end).multiplyScalar(0.5);
      sides.forEach(({ sign, base, arm }, i) => {
        base.position.copy(middle).addScaledVector(across, sign * PLATE.side).addScaledVector(back, PLATE.behind);
        base.lookAt(base.position.clone().add(back));
        const to = held[i];
        arm.visible = !!to;
        if (!to) return;
        arm.position.addVectors(base.position, to).multiplyScalar(0.5);
        arm.scale.z = base.position.distanceTo(to);
        arm.lookAt(to);
      });
    },
    dispose(): void {
      root.removeFromParent();
      material.dispose();
      plate.dispose();
      rod.dispose();
    },
  };
}
