/** The frame of the whole body over its two girdles: those of the body path, or its own in the air. */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import { createGirdle, type createBodyPath, type Girdle } from './body-path';

export function createBodyFrame(path: ReturnType<typeof createBodyPath>, animal: AnimalMotion) {
  const center = new Vector3();
  /** of the whole body: from the hips to the shoulders, and away from the surfaces under both */
  const forward = new Vector3(0, 0, 1);
  const up = new Vector3(0, 1, 0);
  const frame = new Quaternion();
  const position = new Vector3();
  let heading = 0;
  const basis = new Matrix4();
  const side = new Vector3();
  /** the girdles in the air: rigid with the body */
  const flying = { front: createGirdle(), rear: createGirdle() };
  /** how far the girdles were from the ground's when it touched down: given up while the hind legs come down */
  const touched = [createGirdle(), createGirdle()] as const;
  const settling = [createGirdle(), createGirdle()] as const;
  const girdles = (): readonly [Girdle, Girdle] => {
    if (body.isAirborne) return [flying.front, flying.rear];
    if (body.settle === null) return [path.front, path.rear];
    const left = 1 - MathUtils.smoothstep(body.settle / animal.jump.hindTime, 0, 1);
    for (const [i, ground] of [path.front, path.rear].entries()) {
      const shown = settling[i]!;
      const before = touched[i]!;
      shown.point.copy(ground.point).addScaledVector(before.point, left);
      shown.up.copy(ground.up).lerp(before.up, left).normalize();
      shown.forward.copy(ground.forward).lerp(before.forward, left).normalize();
    }
    return settling;
  };
  const body = {
    center,
    forward,
    up,
    frame,
    position,
    flying,
    touched,
    girdles,
    isAirborne: false,
    /** since it touched down, seconds; null once the hind legs are down */
    settle: null as number | null,
    get heading() {
      return heading;
    },
    read() {
      const [front, rear] = girdles();
      center.addVectors(front.point, rear.point).multiplyScalar(0.5);
      forward.subVectors(front.point, rear.point).normalize();
      up.addVectors(front.up, rear.up);
      up.addScaledVector(forward, -up.dot(forward));
      if (up.lengthSq() < 1e-6) up.copy(rear.up);
      up.normalize();
      frame.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, forward), up, forward));
      position.copy(center).addScaledVector(up, -animal.mover.squat);
      // straight up a wall there is no compass direction: the last one stands
      if (Math.hypot(forward.x, forward.z) > 0.3) heading = Math.atan2(forward.x, forward.z);
    },
  };
  body.read();
  return body;
}

export type BodyFrame = ReturnType<typeof createBodyFrame>;
