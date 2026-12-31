/** Stand-in for a held pistol, built round the points of its data. Weapon space as `shared/holdable.ts` has it. */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { HeldPlace } from '../core/skeleton/grip-pose';
import type { Holdable } from '../shared/holdable';

/** meters: width of slide and grip, height of the slide, size of the grip and of a sight */
const WIDTH = 0.03;
const SLIDE = 0.035;
const GRIP = { height: 0.1, length: 0.045, rake: 0.25 };
const POST = 0.008;
/** the notch of the rear sight and the front post seen in it */
const NOTCH = 0.007;
const BEAD = 0.0035;

export function createHoldableView({ sight, muzzle }: Holdable) {
  const root = new Group();
  const material = new MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, metalness: 0.4 });
  const geometries: BoxGeometry[] = [];
  const box = (width: number, height: number, length: number, y: number, z: number): Mesh => {
    const geometry = new BoxGeometry(width, height, length);
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(0, y, z);
    mesh.castShadow = true;
    root.add(mesh);
    return mesh;
  };
  const length = muzzle[2] - sight.rear[2];
  box(WIDTH, SLIDE, length, muzzle[1], sight.rear[2] + length / 2);
  box(WIDTH, GRIP.height, GRIP.length, muzzle[1] - GRIP.height / 2, sight.rear[2] + GRIP.length / 2).rotation.x = GRIP.rake;
  // the tops of the sights lie on the sight line, above the slide
  const top = muzzle[1] + SLIDE / 2;
  const tall = sight.rear[1] - top;
  for (const side of [-1, 1]) box(POST, tall, POST, top + tall / 2, sight.rear[2]).position.x = (side * (NOTCH + POST)) / 2;
  box(BEAD, tall, POST, top + tall / 2, muzzle[2] - POST);
  root.visible = false;
  return {
    root,
    update(place: HeldPlace | null): void {
      root.visible = place !== null;
      if (!place) return;
      root.position.copy(place.position);
      root.quaternion.copy(place.turn);
    },
    dispose(): void {
      root.removeFromParent();
      material.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
