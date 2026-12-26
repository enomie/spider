import { Vector3, type Camera } from 'three';
import type { MoveInput } from '../core';

const DIRECTIONS: Record<string, readonly [forward: number, right: number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
};

/** Held movement keys, turned into a move input relative to where the camera looks. */
export function createKeyboard() {
  const held = new Set<string>();
  addEventListener('keydown', (event) => {
    if (!(event.code in DIRECTIONS) || event.metaKey || event.ctrlKey) return;
    held.add(event.code);
    // arrows would otherwise change the focused dropdown
    event.preventDefault();
  });
  addEventListener('keyup', (event) => held.delete(event.code));
  addEventListener('blur', () => held.clear());

  const look = new Vector3();
  return {
    read(camera: Camera): MoveInput {
      let forward = 0;
      let right = 0;
      for (const code of held) {
        forward += DIRECTIONS[code]![0];
        right += DIRECTIONS[code]![1];
      }
      camera.getWorldDirection(look).setY(0).normalize();
      const x = look.x * forward - look.z * right;
      const z = look.z * forward + look.x * right;
      const length = Math.max(1, Math.hypot(x, z));
      return { x: x / length, z: z / length };
    },
  };
}
