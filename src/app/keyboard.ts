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

const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
/** while flying: up and down */
const UP_KEY = 'Space';
const DOWN = new Set(['ControlLeft', 'ControlRight']);

/**
 * Held movement keys, turned into a move input relative to where the camera looks; `actions` run once per key press and
 * `releases` when that key comes up again, both by key code. `cancel` runs when the window loses focus.
 */
export function createKeyboard(
  actions: Partial<Record<string, () => void>> = {},
  releases: Partial<Record<string, () => void>> = {},
  cancel: () => void = () => undefined,
  isBlocked: () => boolean = () => false,
) {
  /** action keys currently down */
  const pressed = new Set<string>();
  const held = new Set<string>();
  const sprintKeys = new Set<string>();
  const downKeys = new Set<string>();
  window.addEventListener('keydown', (event) => {
    // typing in a field of the editor must not move the creature
    if (isBlocked() || event.metaKey || event.target instanceof HTMLInputElement) return;
    const action = actions[event.code];
    if (action) {
      if (!event.repeat) {
        pressed.add(event.code);
        action();
      }
    } else if (SPRINT.has(event.code)) {
      sprintKeys.add(event.code);
      return;
    } else if (DOWN.has(event.code)) {
      downKeys.add(event.code);
    } else if (event.code in DIRECTIONS) {
      held.add(event.code);
    } else {
      return;
    }
    // arrows would otherwise change the focused dropdown
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    sprintKeys.delete(event.code);
    downKeys.delete(event.code);
    if (pressed.delete(event.code)) releases[event.code]?.();
  });
  /** forgets all held keys */
  const reset = (): void => {
    held.clear();
    sprintKeys.clear();
    downKeys.clear();
    pressed.clear();
    cancel();
  };
  window.addEventListener('blur', reset);

  const look = new Vector3();
  return {
    reset,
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
      return { x: x / length, y: Number(pressed.has(UP_KEY)) - Number(downKeys.size > 0), facing: { x: look.x, z: look.z }, z: z / length, isSprinting: sprintKeys.size > 0 };
    },
  };
}
