import { ArrowHelper, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import type { Role } from '../core/posture';
import type { PostureSense } from '../core/posture';

export const ROLE_COLORS: Record<Role, number> = {
  clear: 0x9a9a9a,
  push: 0xff5a3c,
  swing: 0xffb020,
  catch: 0x4ad8ff,
  free: 0xff4ad8,
  plant: 0xffffff,
  lift: 0x8dff7a,
};
const DOWN = new Vector3(0, -1, 0);

/** Debug view of a limp body's posture: the role of each limb at its end, filled when it rests on something. */
export function createPostureView(size: number) {
  const root = new Group();
  root.visible = false;
  const sphere = new SphereGeometry(size, 10, 8);
  const marks: Mesh<SphereGeometry, MeshBasicMaterial>[] = [];
  const arrow = new ArrowHelper(DOWN, new Vector3(), size * 12, 0xffffff);
  root.add(arrow);
  return {
    root,
    update({ limbs }: PostureSense, roles: readonly Role[], center: Vector3): void {
      arrow.position.copy(center).y += size * 14;
      while (marks.length < limbs.length) {
        const mark = new Mesh(sphere, new MeshBasicMaterial({ depthTest: false, transparent: true }));
        marks.push(mark);
        root.add(mark);
      }
      marks.forEach((mark, i) => {
        mark.visible = i < limbs.length;
        if (!mark.visible) return;
        const limb = limbs[i]!;
        mark.position.copy(limb.end);
        mark.material.color.setHex(ROLE_COLORS[roles[i]!]);
        mark.material.wireframe = !limb.isTouching;
      });
    },
  };
}
