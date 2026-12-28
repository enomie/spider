/** A body net drawn as one low-poly mesh that bends with the skeleton: one bone per segment. */
import { Bone, BufferGeometry, Color, Float32BufferAttribute, Matrix4, MeshStandardNodeMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three/webgpu';
import type { BodyNet } from '../../core/skeleton/body-net';
import type { SegmentPose } from '../../core/skeleton/skeleton';
import { DEFAULT_FIGURE_COLORS, hexOf, type FigureColors } from '../../shared/skeleton/body-palette';

const ONE = new Vector3(1, 1, 1);

/** `net` is the whole body, both halves, made in the pose `bind` */
export function createBodyVisual(net: BodyNet, bind: readonly SegmentPose[], figure: FigureColors = DEFAULT_FIGURE_COLORS) {
  const corners = net.triangles.flatMap(([a, b, c]) => [a, b, c]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((i) => [...net.points[i]!.p]), 3));
  const color = new Color();
  const colors = net.triangles.flatMap(([, , , name]) => {
    color.setHex(hexOf(name, figure));
    return Array.from({ length: 3 }, () => [color.r, color.g, color.b]).flat();
  });
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const indices = corners.flatMap((i) => [0, 1, 2, 3].map((slot) => net.points[i]!.w[slot]?.[0] ?? 0));
  const weights = corners.flatMap((i) => [0, 1, 2, 3].map((slot) => net.points[i]!.w[slot]?.[1] ?? 0));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  geometry.computeVertexNormals();
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, flatShading: true });
  const root = new SkinnedMesh(geometry, material);
  root.castShadow = root.receiveShadow = true;
  // the bounds of the bind pose say nothing about where it walks
  root.frustumCulled = false;

  // the bones hang on nothing: their world matrices are set straight from the pose
  const bones = bind.map(() => {
    const bone = new Bone();
    bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
    return bone;
  });
  const inverses = bind.map(({ start, orientation }) => new Matrix4().compose(start, orientation, ONE).invert());
  root.bind(new Skeleton(bones, inverses), new Matrix4());

  return {
    root,
    update(poses: readonly SegmentPose[]): void {
      bones.forEach((bone, i) => bone.matrixWorld.compose(poses[i]!.start, poses[i]!.orientation, ONE));
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
      root.skeleton.dispose();
      root.removeFromParent();
    },
  };
}
