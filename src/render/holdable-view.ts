/** Stand-in for a held weapon, built round the points of its data. Weapon space as `shared/holdable.ts` has it. */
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
/** of the long weapons: their body, the stock under its end, and how far apart their sights stand */
const BODIES = { shoulderPocket: { width: 0.055, height: 0.075 }, shoulderTop: { width: 0.11, height: 0.11 } };
const STOCK = { height: 0.13, length: 0.07 };
const SIGHT_BASE = 0.3;
/** a magazine, and how far ahead of the wrist taking it */
const CLIP = { width: 0.025, height: 0.07, length: 0.035, reach: 0.07 };

export function createHoldableView({ sight, muzzle, anchor, magazine }: Holdable) {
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
  // the pistol begins at its rear sight, a long weapon where it rests on the body
  const back = anchor ? anchor.at[2] : sight.rear[2];
  const length = muzzle[2] - back;
  const body = anchor ? BODIES[anchor.on] : { width: WIDTH, height: SLIDE };
  box(body.width, body.height, length, muzzle[1], back + length / 2);
  box(WIDTH, GRIP.height, GRIP.length, muzzle[1] - GRIP.height / 2, anchor ? -GRIP.length / 2 : back + GRIP.length / 2).rotation.x = GRIP.rake;
  if (anchor?.on === 'shoulderPocket') box(WIDTH, STOCK.height, STOCK.length, muzzle[1] - STOCK.height / 2, back + STOCK.length / 2);
  // the tops of the sights lie on the sight line, above the body; beside it, a bracket holds them
  const top = muzzle[1] + body.height / 2;
  const tall = sight.rear[1] - top;
  const front = anchor ? sight.rear[2] + SIGHT_BASE : muzzle[2] - POST;
  const [side] = sight.rear;
  for (const way of [-1, 1]) box(POST, tall, POST, top + tall / 2, sight.rear[2]).position.x = side + (way * (NOTCH + POST)) / 2;
  box(BEAD, tall, POST, top + tall / 2, front).position.x = side;
  if (Math.abs(side) > body.width / 2) box(side + POST, POST, front - sight.rear[2] + POST, top - POST / 2, (sight.rear[2] + front) / 2).position.x = side / 2;
  // the magazine sits by the hand that takes it, and goes with the hand while it is out
  const inPlace = box(CLIP.width, CLIP.height, CLIP.length, 0, 0);
  inPlace.position.set(0, magazine.wrist[1] + CLIP.height / 2, magazine.wrist[2] + CLIP.reach);
  const spot = inPlace.position.clone();
  root.visible = false;
  return {
    root,
    update(place: HeldPlace | null): void {
      root.visible = place !== null;
      if (place?.magazine) inPlace.position.copy(place.magazine).sub(place.position).applyQuaternion(place.turn.clone().invert());
      else inPlace.position.copy(spot);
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
