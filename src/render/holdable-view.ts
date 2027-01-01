/** Stand-in for a held weapon, built round the points of its data. Weapon space as `shared/holdable.ts` has it. */
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { HeldPlace } from '../core/skeleton/grip-pose';
import type { Holdable } from '../shared/holdable';
import { holdableShapes, type HoldablePart } from '../shared/holdable-shape';

/** a color for each function, to tell the parts apart while developing */
const COLORS: Record<HoldablePart | 'magazine', number> = { barrel: 0x8a8d90, sight: 0x1f3a93, grip: 0x8b1a1a, magazine: 0x2f7d32 };

/** a magazine, and how far ahead of the wrist taking it */
const CLIP = { width: 0.025, height: 0.07, length: 0.035, reach: 0.07 };

export function createHoldableView(holdable: Holdable) {
  const { magazine } = holdable;
  const root = new Group();
  const materials = new Map(Object.entries(COLORS).map(([part, color]) => [part, new MeshStandardMaterial({ color, roughness: 0.7 })]));
  const geometries: BoxGeometry[] = [];
  const box = (part: HoldablePart | 'magazine', width: number, height: number, length: number, y: number, z: number): Mesh => {
    const geometry = new BoxGeometry(width, height, length);
    geometries.push(geometry);
    const mesh = new Mesh(geometry, materials.get(part));
    mesh.position.set(0, y, z);
    mesh.castShadow = true;
    root.add(mesh);
    return mesh;
  };
  for (const { part, size, at, rake } of holdableShapes(holdable)) {
    const mesh = box(part, size[0], size[1], size[2], at[1], at[2]);
    mesh.position.x = at[0];
    mesh.rotation.x = rake ?? 0;
  }
  // the magazine sits by the hand that takes it, and goes with the hand while it is out
  const inPlace = box('magazine', CLIP.width, CLIP.height, CLIP.length, 0, 0);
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
      for (const material of materials.values()) material.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
