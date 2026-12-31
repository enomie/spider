/** What the keys ask of one with a weapon in hand: facing and travel apart, the sprint and aiming against each other. */
import type { Vector3 } from 'three';
import type { MoveInput } from '../core/move-input';

/** meters ahead a lowered weapon is carried toward */
const CARRIED_AHEAD = 20;

/**
 * `input` of one armed, its body at `center`, wanting to hit `point`. Standing or going any way it faces the point,
 * or the view it is played in. Aiming it walks; sprinting it turns where it goes and lets the weapon point there.
 */
export function armInput(input: MoveInput, center: Vector3, point: Vector3, isAiming: boolean, isPlaying: boolean) {
  const isRunning = !!input.isSprinting && !isAiming && (input.x !== 0 || input.z !== 0);
  const facing = isPlaying && input.facing ? input.facing : { x: point.x - center.x, z: point.z - center.z };
  const length = Math.hypot(input.x, input.z) || 1;
  return {
    input: { ...input, facing, isFacingView: true, isArmed: true, isSprinting: isRunning },
    target: isRunning ? center.clone().set(center.x + (input.x / length) * CARRIED_AHEAD, center.y, center.z + (input.z / length) * CARRIED_AHEAD) : point,
  };
}
