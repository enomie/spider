/**
 * Moving through the air: kinematic, with limits from the definition, checked against the world. Knows nothing of the
 * body it moves, so any skeleton can fly with it.
 */
import { MathUtils, Vector3 } from 'three';
import type { FlyingDefinition } from '../shared/creature-definition';
import type { Surface } from './surface';
import { signedAngle } from './math';

const LEVEL_UP = new Vector3(0, 1, 0);

/** lean of the body at full climb and in the tightest turn, radians */
const LEAN = { pitch: 0.35, roll: 0.5 };
const UP = new Vector3(0, 1, 0);
/** gliding: share of the acceleration that slows a coasting body, and the speed (share of cruise) it ends at */
const COAST = { drag: 0.2, until: 0.45 };
/** at full cruise the wings rest for `length` seconds out of every `every` */
const REST = { every: 1.8, length: 0.35, from: 0.85 };

export interface FlyingBody {
  position: Vector3;
  velocity: Vector3;
  /** level heading */
  forward: Vector3;
}

export interface Lean {
  /** nose up is positive */
  pitch: number;
  /** into a left turn is positive */
  roll: number;
  /** the wings may be held still */
  isGliding: boolean;
}

export function createFlying(surface: Surface, limits: FlyingDefinition, clearance: number) {
  const target = new Vector3();
  const before = new Vector3();
  const intended = new Vector3();
  const heading = new Vector3();
  let cruised = 0;

  /** one step toward `wanted`, a direction of length 0..1; no length hovers */
  return (body: FlyingBody, wanted: Vector3, isSprinting: boolean, dt: number, facing?: Vector3): Lean => {
    const { position, velocity, forward } = body;
    let turn = 0;
    if (limits.holdsHeading && facing && facing.lengthSq() > 0) heading.copy(facing);
    else heading.set(wanted.x, 0, wanted.z);
    if (heading.lengthSq() > 1e-4) {
      const difference = signedAngle(forward, heading, LEVEL_UP);
      const limit = MathUtils.degToRad(limits.turnRate) * dt;
      const step = MathUtils.clamp(difference, -limit, limit);
      forward.applyAxisAngle(UP, step).normalize();
      turn = step / limit;
    }
    const top = isSprinting ? limits.sprintSpeed : limits.speed;
    target.copy(wanted).clampLength(0, 1).multiplyScalar(top);
    const isSteered = wanted.lengthSq() > 1e-4;
    const isCoasting = !!limits.canGlide && !isSteered && velocity.length() > limits.speed * COAST.until;
    cruised = isSteered && velocity.length() > limits.speed * REST.from ? cruised + dt : 0;
    const isResting = !!limits.canGlide && cruised % REST.every > REST.every - REST.length;
    velocity.add(target.sub(velocity).clampLength(0, limits.acceleration * (isCoasting ? COAST.drag : 1) * dt));

    before.copy(position);
    position.addScaledVector(velocity, dt);
    intended.copy(position);
    surface.keepOutside(before, position, clearance);
    // slide: drop the speed into whatever pushed back
    const push = intended.sub(position).negate();
    if (push.lengthSq() > 1e-12) {
      push.normalize();
      velocity.addScaledVector(push, -Math.min(0, velocity.dot(push)));
    }
    const share = Math.min(1, velocity.length() / limits.speed);
    return {
      pitch: LEAN.pitch * MathUtils.clamp(velocity.y / limits.speed, -1, 1),
      roll: LEAN.roll * turn * share,
      isGliding: isCoasting || isResting,
    };
  };
}
