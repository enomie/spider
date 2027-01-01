/** A worn pack as a thing of its own on the back, its status light following the wearer's state. */
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import type { Place } from '../core/skeleton/slots';
import type { Backpack } from '../shared/backpack';
import { STATUS_LOOKS, type StatusState } from '../shared/skeleton/body-palette';
import type { Triple } from '../shared/holdable';

/** of one blink, milliseconds */
const BLINK = 330;

export function createBackpackView({ color, shell, extras, light, nozzles }: Backpack) {
  const root = new Group();
  const cloth = new MeshStandardMaterial({ color, roughness: 0.8 });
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
  const materials = [cloth, dark, glow];
  for (const extra of extras ?? []) {
    const material = new MeshStandardMaterial({ color: extra.color, roughness: 0.8 });
    materials.push(material);
    add(new BoxGeometry(...extra.size), material, extra.at);
  }
  if (light) add(new BoxGeometry(...light.size), glow, light.at);
  for (const at of nozzles?.at ?? []) add(new CylinderGeometry(nozzles!.top, nozzles!.bottom, nozzles!.length, 8), dark, at);
  let look: (typeof STATUS_LOOKS)[StatusState] = STATUS_LOOKS.full;
  return {
    root,
    setStatus(state: StatusState): void {
      look = STATUS_LOOKS[state];
    },
    /** `place` of pack space in the world */
    update({ position, turn }: Place): void {
      glow.emissive.setHex(!look.isBlinking || Math.floor(performance.now() / BLINK) % 2 ? look.color : 0);
      root.position.copy(position);
      root.quaternion.copy(turn);
    },
    dispose(): void {
      root.removeFromParent();
      for (const material of materials) material.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
