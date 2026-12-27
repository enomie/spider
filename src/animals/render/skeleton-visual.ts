/** The skeleton as sticks and balls: a ball of the joint's thickness at every joint, tapered sticks between. */
import { CylinderGeometry, Group, Mesh, MeshStandardNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import type { Segment, SegmentPose } from '../core/skeleton';

const BALL = new SphereGeometry(1, 16, 12);
/** share of the thickness the stick keeps, so the balls stand out */
const STICK = 0.55;
const UP = new Vector3(0, 1, 0);

export function createSkeletonVisual(segments: readonly Segment[]) {
  const root = new Group();
  const bone = new MeshStandardNodeMaterial({ color: 0xd98b2b, roughness: 0.7 });
  const joint = new MeshStandardNodeMaterial({ color: 0x3a2a1c, roughness: 0.6 });
  const add = (geometry: SphereGeometry | CylinderGeometry, material: MeshStandardNodeMaterial): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const parts = segments.map(({ definition }) => {
    const [near, far] = definition.thickness;
    const stick = add(new CylinderGeometry(far * STICK, near * STICK, definition.length, 12), bone);
    const start = add(BALL, joint);
    start.scale.setScalar(near * 0.75);
    const end = add(BALL, bone);
    end.scale.setScalar(far * STICK);
    return { stick, start, end };
  });

  return {
    root,
    update(poses: readonly SegmentPose[]): void {
      parts.forEach(({ stick, start, end }, i) => {
        const pose = poses[i]!;
        start.position.copy(pose.start);
        end.position.copy(pose.end);
        stick.position.lerpVectors(pose.start, pose.end, 0.5);
        stick.quaternion.setFromUnitVectors(UP, new Vector3().subVectors(pose.end, pose.start).normalize());
      });
    },
    dispose(): void {
      for (const { stick } of parts) stick.geometry.dispose();
      bone.dispose();
      joint.dispose();
      root.removeFromParent();
    },
  };
}
