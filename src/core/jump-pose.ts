import { MathUtils, Vector3 } from 'three';

/** seconds the feet stay behind at take-off while the legs stretch */
export const PUSH_TIME = 0.07;
/** seconds from take-off until the legs have left the ground position */
const LIFT_TIME = 0.16;

const trailing = new Vector3();
const gathered = new Vector3();

/**
 * Where a foot is during a jump, relative to the body origin in body space. Front legs reach ahead, rear legs stretch
 * back, all are gathered in mid flight and spread again for the landing.
 *
 * `rest` is the standing position of the foot, `airTime` seconds since take-off, `progress` 0..1 of a planned flight
 * (stays 0 in a fall, which keeps the legs gathered). `scale` is the size of the creature.
 */
export function airbornePose(rest: Vector3, airTime: number, progress: number, out: Vector3, scale = 1): Vector3 {
  const isFront = rest.z > 0;
  trailing.set(rest.x * 0.65, isFront ? rest.y * 0.2 : rest.y * 1.5, rest.z + (isFront ? 0.3 : -0.35) * scale);
  gathered.set(rest.x * 0.7, rest.y * 0.7, rest.z * 0.7);
  out.copy(trailing).lerp(gathered, MathUtils.smoothstep(airTime, LIFT_TIME, LIFT_TIME + 0.25));
  // front legs reach for the surface a little before the rear legs
  const landing = MathUtils.smoothstep(progress, isFront ? 0.55 : 0.7, isFront ? 0.85 : 1);
  return out.lerp(rest, landing);
}

/** share of the way from the take-off spot to the flight pose */
export const liftBlend = (airTime: number): number => MathUtils.smoothstep(airTime, PUSH_TIME, LIFT_TIME);
