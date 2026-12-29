/** A hand (or a foot) on a face or ledge: it gets from hold to hold by the step planner, like any foot. */
import { Matrix4, Vector3 } from 'three';
import type { Surface } from '../surface';
import { createLimb, createStepper, liftFoot, swingFoot, type Limb } from '../step-planner';
import type { Girdle } from './body-path';
import { WORLD_UP } from '../math';


export function createHold(surface: Surface, girdle: Girdle, sole: number, reach: number, length: number) {
  const stepper = createStepper();
  const limb = createLimb({ height: reach, sole, length, most: 1, least: 0, clearance: 0.1 });
  const point = new Vector3();
  const basis = new Matrix4();
  const side = new Vector3();
  const ahead = new Vector3();
  let isMoving = false;
  let seconds = 1;

  /** reaching for `place`, on a surface that looks `up` */
  const limbAt = (place: Vector3, up: Vector3): Limb => {
    limb.joint.copy(girdle.point);
    limb.body.copy(girdle.point);
    limb.up.copy(up);
    side.crossVectors(WORLD_UP, girdle.forward).normalize();
    limb.frame.setFromRotationMatrix(basis.makeBasis(side, up, ahead.crossVectors(side, up)));
    limb.home.copy(place);
    limb.place.copy(place);
    return limb;
  };

  return {
    point,
    get isMoving() {
      return isMoving;
    },
    move(place: Vector3, up: Vector3, duration: number): void {
      const { frame } = limbAt(place, up);
      seconds = duration;
      liftFoot(stepper, duration);
      stepper.liftoff.subVectors(point, place).applyQuaternion(frame.invert());
      isMoving = true;
    },
    step(dt: number, place: Vector3, up: Vector3): void {
      if (!isMoving) return;
      isMoving = !swingFoot(surface, stepper, point, () => limbAt(place, up), {
        dt, cadence: 1 / seconds, stance: 0, stepHeight: 0.08, fastest: 4, settle: 0.05, isAwaited: false, isClearing: false,
      });
    },
    shift(x: number, z: number): void {
      for (const each of [point, stepper.foothold, stepper.swingEnd]) {
        each.x -= x;
        each.z -= z;
      }
    },
  };
}
