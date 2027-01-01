/** A worn pack as a thing of its own on the back, its status light following the wearer's state. */
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { createBackFrame } from '../core/skeleton/back-frame';
import type { Backpack } from '../shared/backpack';
import { STATUS_LOOKS, type StatusState } from '../shared/skeleton/body-palette';
import type { Triple } from '../shared/holdable';
import type { Segment, SegmentPose } from '../shared/skeleton/segment-types';

/** of one blink, milliseconds */
const BLINK = 330;

export function createBackpackView(segments: readonly Segment[], { shell, light, nozzles }: Backpack) {
  const frame = createBackFrame(segments);
  const root = new Group();
  root.matrixAutoUpdate = false;
  const cloth = new MeshStandardMaterial({ color: 0x55584f, roughness: 0.8 });
  const dark = new MeshStandardMaterial({ color: 0x1c1d1b, roughness: 0.6 });
  const glow = new MeshStandardMaterial({ color: 0x000000 });
  const geometries: BufferGeometry[] = [];
  const add = (geometry: BufferGeometry, material: MeshStandardMaterial, at: Triple): Mesh => {
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...at);
    mesh.castShadow = true;
    root.add(mesh);
    return mesh;
  };
  add(new BoxGeometry(...shell.size), cloth, shell.at);
  if (light) add(new BoxGeometry(...light.size), glow, light.at);
  for (const at of nozzles?.at ?? []) add(new CylinderGeometry(nozzles!.top, nozzles!.bottom, nozzles!.length, 8), dark, at);
  let look: (typeof STATUS_LOOKS)[StatusState] = STATUS_LOOKS.full;
  return {
    root,
    setStatus(state: StatusState): void {
      look = STATUS_LOOKS[state];
    },
    update(poses: readonly SegmentPose[]): void {
      glow.emissive.setHex(!look.isBlinking || Math.floor(performance.now() / BLINK) % 2 ? look.color : 0);
      frame(poses, root.matrix);
      root.matrixWorldNeedsUpdate = true;
    },
    dispose(): void {
      root.removeFromParent();
      for (const material of [cloth, dark, glow]) material.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
