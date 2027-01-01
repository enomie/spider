/** The drawn crate: a box with a rim on top and below. */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Crate } from '../shared/crate';

const RIM = 0.04;

export function createCrateView({ size: [width, height, depth] }: Crate) {
  const root = new Group();
  const wood = new MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 });
  const dark = new MeshStandardMaterial({ color: 0x5a432a, roughness: 0.9 });
  const body = new BoxGeometry(width - 0.01, height, depth - 0.01);
  const rim = new BoxGeometry(width, RIM, depth);
  for (const [geometry, material, y] of [[body, wood, 0], [rim, dark, (height - RIM) / 2], [rim, dark, (RIM - height) / 2]] as const) {
    const mesh = new Mesh(geometry, material);
    mesh.position.y = y;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  root.visible = false;
  return {
    root,
    update(crate: Crate, isShown: boolean): void {
      root.visible = isShown;
      root.position.copy(crate.position);
      root.rotation.y = crate.yaw;
    },
  };
}
