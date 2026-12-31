/** A body net drawn as one low-poly mesh that bends with the skeleton: one bone per segment. */
import { Bone, BufferGeometry, Color, Float32BufferAttribute, Matrix4, MeshStandardNodeMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { AnimalCoat } from '../../shared/skeleton/animal-coats';
import { stripedColor } from '../creature/decoration';
import { createFurCoat } from '../creature/fur';
import { buildCoatAttributes } from './coat-attributes';
import { DEFAULT_FIGURE_COLORS, hexOf, type FigureColors, type StatusState } from '../../shared/skeleton/body-palette';
import { createBodyGlow, setGlowAttribute } from './body-glow';
import type { BodyNet } from '../../shared/skeleton/body-net-types';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

const ONE = new Vector3(1, 1, 1);

interface Fur {
  coat: AnimalCoat;
  segments: readonly Segment[];
}

/** `net` is the whole body, both halves, made in the pose `bind` */
export function createBodyVisual(net: BodyNet, bind: readonly SegmentPose[], figure: FigureColors = DEFAULT_FIGURE_COLORS, fur?: Fur) {
  const corners = net.triangles.flatMap(([a, b, c]) => [a, b, c]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(corners.flatMap((i) => [...net.points[i]!.p]), 3));
  const color = new Color();
  const colors = net.triangles.flatMap(([, , , name]) => {
    color.setHex(hexOf(name, figure));
    return Array.from({ length: 3 }, () => [color.r, color.g, color.b]).flat();
  });
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  setGlowAttribute(geometry, net.triangles.map((t) => t[3]), 3);
  const indices = corners.flatMap((i) => [0, 1, 2, 3].map((slot) => net.points[i]!.w[slot]?.[0] ?? 0));
  const weights = corners.flatMap((i) => [0, 1, 2, 3].map((slot) => net.points[i]!.w[slot]?.[1] ?? 0));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  geometry.computeVertexNormals();
  const material = new MeshStandardNodeMaterial({ roughness: 0.8, flatShading: true });
  const coatAttributes = fur && buildCoatAttributes(net, fur.segments, fur.coat);
  let skinColor = attribute<'vec3'>('color', 'vec3') as unknown as Parameters<typeof stripedColor>[0];
  if (coatAttributes) {
    geometry.setAttribute('stripe', new Float32BufferAttribute(coatAttributes.stripe, 1));
    skinColor = stripedColor(skinColor, attribute<'float'>('stripe', 'float'));
  }
  const glow = createBodyGlow(material, skinColor);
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

  // the shells share the points of the skin, only their normals are smooth
  const coat = fur && createFurCoat({}, new Vector3(0, 1, 0));
  const shellGeometry = new BufferGeometry();
  let shells: SkinnedMesh | undefined;
  if (coat && coatAttributes) {
    for (const name of ['position', 'color', 'stripe', 'skinIndex', 'skinWeight']) shellGeometry.setAttribute(name, geometry.getAttribute(name));
    shellGeometry.setAttribute('normal', new Float32BufferAttribute(coatAttributes.normal, 3));
    shellGeometry.setAttribute('hairLength', new Float32BufferAttribute(coatAttributes.hairLength, 1));
    shells = coat.wearSkin(root, shellGeometry, skinColor, fur.coat.grizzle);
  }
  let isFurry = true;

  return {
    root,
    /** `viewpoint` is the camera position, which sets the distance level of the fur */
    update(poses: readonly SegmentPose[], viewpoint?: Vector3): void {
      bones.forEach((bone, i) => bone.matrixWorld.compose(poses[i]!.start, poses[i]!.orientation, ONE));
      // the middle of the trunk
      coat?.update(poses[1]!.start, viewpoint);
      if (shells && !isFurry) shells.visible = false;
    },
    /** what the status light shows */
    setStatus: (state: StatusState): void => {
      glow.set(state);
    },
    setFur(isOn: boolean): void {
      isFurry = isOn;
      if (shells) shells.visible = isOn;
    },
    dispose(): void {
      coat?.dispose();
      shellGeometry.dispose();
      geometry.dispose();
      material.dispose();
      root.skeleton.dispose();
      root.removeFromParent();
    },
  };
}
