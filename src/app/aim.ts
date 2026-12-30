import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import { isWorld } from '../core/surface';

const MAX_DISTANCE = 100;

export interface Aim {
  point: Vector3;
  normal: Vector3;
}

/** The surface under the mouse pointer. */
export function createAim(rapier: typeof RAPIER, world: RAPIER.World, element: HTMLElement) {
  const pointer = new Vector2();
  let isOver = false;
  element.addEventListener('pointermove', (event) => {
    const box = element.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    isOver = true;
  });
  element.addEventListener('pointerleave', () => (isOver = false));

  const raycaster = new Raycaster();
  const aim: Aim = { point: new Vector3(), normal: new Vector3() };
  const middle = new Vector2();
  return {
    /** `isCentered`: at the middle of the view, not at the pointer */
    read(camera: Camera, isCentered = false): Aim | null {
      if (!isOver && !isCentered) return null;
      raycaster.setFromCamera(isCentered ? middle : pointer, camera);
      const { origin, direction } = raycaster.ray;
      const hit = world.castRayAndGetNormal(new rapier.Ray(origin, direction), MAX_DISTANCE, true, undefined, undefined, undefined, undefined, isWorld);
      if (!hit) return null;
      aim.point.copy(direction).multiplyScalar(hit.timeOfImpact).add(origin);
      aim.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
      return aim;
    },
  };
}
