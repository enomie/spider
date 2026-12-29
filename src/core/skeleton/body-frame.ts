/** The frame of the whole body over its two girdles: those of the body path, or its own in the air. */
import { Matrix4, Quaternion, Vector3 } from 'three';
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
  const girdles = (): readonly [Girdle, Girdle] => (body.isAirborne || body.isTurning ? [flying.front, flying.rear] : [path.front, path.rear]);
  const body = {
    center,
    forward,
    up,
    frame,
    position,
    flying,
    girdles,
    isAirborne: false,
    /** down, the trunk not yet turned all the way */
    isTurning: false,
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
