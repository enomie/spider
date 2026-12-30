/** Playing instead of looking on: the mouse turns the view, from behind the shoulder or through its own eyes. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { isWorld } from '../core/surface';

export const VIEW_MODES = ['view', 'third', 'first'] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

/** radians per pixel of mouse travel, and how far up and down it looks */
const SENSITIVITY = 0.0025;
const PITCH = 1.3;
/** behind the shoulder: distance, height over the middle and aside to the right, as shares of the reach */
const THIRD = { back: 0.6, up: 0.14, aside: 0.12 };
/** near plane as a share of the reach, and at most */
const NEAR = { share: 0.02, most: 0.1 };
/** share of the way to a wall the camera stays at */
const SHORT = 0.9;

export const nextMode = (mode: ViewMode): ViewMode => VIEW_MODES[(VIEW_MODES.indexOf(mode) + 1) % VIEW_MODES.length]!;

/** where it looks, from yaw (0 is +z, positive to the left) and pitch (positive up) */
export const lookWay = (yaw: number, pitch: number, out = new Vector3()): Vector3 =>
  out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** where the camera stands behind `middle`; `reach` scales with the size of who is played */
export function shoulderSpot(middle: Vector3, way: Vector3, reach: number, pivot: Vector3, out: Vector3): void {
  const right = new Vector3(-way.z, 0, way.x).normalize();
  pivot.copy(middle).addScaledVector(right, reach * THIRD.aside);
  pivot.y += reach * THIRD.up;
  out.copy(pivot).addScaledVector(way, -reach * THIRD.back);
}

export interface Subject {
  /** the middle of its trunk */
  center: Vector3;
  /** where its eyes are, looking along `way` */
  eye(out: Vector3, way: Vector3): Vector3;
  /** how far off it is looked at, meters */
  reach: number;
}

export function createGameCamera(rapier: typeof RAPIER, world: RAPIER.World, element: HTMLElement, camera: PerspectiveCamera) {
  let mode: ViewMode = 'view';
  let yaw = 0;
  let pitch = 0;
  const way = new Vector3();
  const pivot = new Vector3();
  const spot = new Vector3();
  const back = new Vector3();
  const near = camera.near;

  const crosshair = document.createElement('div');
  crosshair.style.cssText = 'position:fixed;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff;opacity:.7;pointer-events:none;display:none';
  element.parentElement!.append(crosshair);

  const lock = (): void => {
    // refused: without the lock the view does not turn until the next click
    if (document.pointerLockElement !== element) void Promise.resolve(element.requestPointerLock()).catch(() => undefined);
  };
  const unlock = (): void => {
    if (document.pointerLockElement === element) document.exitPointerLock();
  };
  element.addEventListener('pointerdown', () => mode !== 'view' && lock());
  window.addEventListener('mousemove', (event) => {
    if (mode === 'view' || document.pointerLockElement !== element) return;
    yaw -= event.movementX * SENSITIVITY;
    pitch = MathUtils.clamp(pitch - event.movementY * SENSITIVITY, -PITCH, PITCH);
  });

  return {
    get mode(): ViewMode {
      return mode;
    },
    cycle(): ViewMode {
      if (mode === 'view') {
        camera.getWorldDirection(way);
        yaw = Math.atan2(way.x, way.z);
        pitch = 0;
      }
      mode = nextMode(mode);
      crosshair.style.display = mode === 'view' ? 'none' : '';
      if (mode === 'view') {
        unlock();
        camera.near = near;
        camera.updateProjectionMatrix();
      } else lock();
      return mode;
    },
    unlock,
    /** puts the camera where the mode has it; in the view mode the orbit controls do */
    update({ center, eye, reach }: Subject): void {
      if (mode === 'view') return;
      lookWay(yaw, pitch, way);
      if (mode === 'first') eye(spot, way);
      else {
        shoulderSpot(center, way, reach, pivot, spot);
        // never behind a wall or under the ground
        const length = back.subVectors(spot, pivot).length();
        back.normalize();
        const hit = world.castRay(new rapier.Ray(pivot, back), length, true, undefined, undefined, undefined, undefined, isWorld);
        if (hit) spot.copy(pivot).addScaledVector(back, hit.timeOfImpact * SHORT);
      }
      const wanted = Math.min(NEAR.most, reach * NEAR.share);
      if (camera.near !== wanted) {
        camera.near = wanted;
        camera.updateProjectionMatrix();
      }
      camera.position.copy(spot);
      camera.lookAt(pivot.copy(spot).add(way));
    },
  };
}
