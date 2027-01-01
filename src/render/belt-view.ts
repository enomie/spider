/** The spare magazines on the belt, round the hips as they lie or stand. */
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { beltPoint } from '../shared/belt';
import type { Holdable } from '../shared/holdable';
import type { Segment, SegmentPose } from '../shared/skeleton/segment-types';

/** meters between two of one kind */
const GAP = 0.008;

export function createBeltView(segments: readonly Segment[], holdables: readonly Holdable[]) {
  const [lower, left, right] = ['lowerBack', 'thighLeft', 'thighRight'].map((id) => segments.findIndex((segment) => segment.id === id)) as [number, number, number];
  const root = new Group();
  root.matrixAutoUpdate = false;
  const material = new MeshStandardMaterial({ color: 0x3a3d33, roughness: 0.8 });
  const geometries: BoxGeometry[] = [];
  const kinds = holdables.map(({ spares: { count, at, size } }) => {
    const geometry = new BoxGeometry(...size);
    geometries.push(geometry);
    return Array.from({ length: count }, (_, i) => {
      const mesh = new Mesh(geometry, material);
      // side by side along the belt, facing out of it
      const [x, , z] = beltPoint(at);
      const angle = at + ((i - (count - 1) / 2) * (size[0] + GAP)) / Math.hypot(x, z);
      mesh.position.set(...beltPoint(angle));
      mesh.rotation.y = angle;
      mesh.castShadow = true;
      root.add(mesh);
      return mesh;
    });
  });
  return {
    root,
    /** `left` of each kind, in the order given */
    update(poses: readonly SegmentPose[], counts: readonly number[]): void {
      kinds.forEach((meshes, kind) => meshes.forEach((mesh, i) => (mesh.visible = i < counts[kind]!)));
      const across = new Vector3().subVectors(poses[left]!.start, poses[right]!.start).normalize();
      const up = new Vector3().subVectors(poses[lower]!.end, poses[lower]!.start);
      up.addScaledVector(across, -up.dot(across)).normalize();
      const hips = new Vector3().addVectors(poses[left]!.start, poses[right]!.start).multiplyScalar(0.5);
      root.matrix.copy(new Matrix4().makeBasis(across, up, new Vector3().crossVectors(across, up)).setPosition(hips));
      root.matrixWorldNeedsUpdate = true;
    },
    dispose(): void {
      root.removeFromParent();
      material.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
