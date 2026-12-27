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

/** view angles around the start view that still count as level, and the steepest climb */
const LEVEL_BAND = 0.1;
const MAX_CLIMB = 1.2;

/**
 * Climb while flying, -1..1: a view flatter than the start view rises, a steeper one sinks. `elevation` is the angle of
 * the view above level, `forward` the held forward input, -1..1.
 */
export function climbFor(elevation: number, neutral: number, forward: number): number {
  const off = elevation - neutral;
  const angle = Math.sign(off) * Math.min(MAX_CLIMB, Math.max(0, Math.abs(off) - LEVEL_BAND));
  return forward * Math.sin(angle);
}

const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);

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
  window.addEventListener('keydown', (event) => {
    // typing in a field of the editor must not move the creature
    if (isBlocked() || event.metaKey || event.ctrlKey || event.target instanceof HTMLInputElement) return;
    const action = actions[event.code];
    if (action) {
      if (!event.repeat) {
        pressed.add(event.code);
        action();
      }
    } else if (SPRINT.has(event.code)) {
      sprintKeys.add(event.code);
      return;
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
    if (pressed.delete(event.code)) releases[event.code]?.();
  });
  /** forgets all held keys */
  const reset = (): void => {
    held.clear();
    sprintKeys.clear();
    pressed.clear();
    cancel();
  };
  window.addEventListener('blur', reset);

  const look = new Vector3();
  return {
    reset,
    read(camera: Camera, neutral = 0): MoveInput {
      let forward = 0;
      let right = 0;
      for (const code of held) {
        forward += DIRECTIONS[code]![0];
        right += DIRECTIONS[code]![1];
      }
      camera.getWorldDirection(look);
      const climb = climbFor(Math.asin(look.y), neutral, Math.sign(forward));
      look.setY(0).normalize();
      const x = look.x * forward - look.z * right;
      const z = look.z * forward + look.x * right;
      const length = Math.max(1, Math.hypot(x, z));
      return { x: x / length, y: climb, z: z / length, isSprinting: sprintKeys.size > 0 };
    },
  };
}
