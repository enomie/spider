/** Playing instead of looking on: the mouse turns the view, from behind the shoulder or through its own eyes. */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { isWorld } from '../core/surface';

const VIEW_MODES = ['view', 'third', 'first'] as const;
type ViewMode = (typeof VIEW_MODES)[number];

/** radians per pixel of mouse travel, and how far up and down it looks */
const SENSITIVITY = 0.0025;
const PITCH = 1.3;
/** behind the shoulder: distance, height over the middle and aside to the right, as shares of the reach */
const THIRD = { back: 0.6, up: 0.14, aside: 0.12 };
/** aiming, seen from the eye instead of the middle of the trunk: close behind the shoulder */
const AIMED = { back: 0.2, up: 0.025, aside: 0.07 };
/** how fast the view goes to the sights and back, shares per second */
const RAISE = 6;
/** meters ahead of the aiming eye the camera stands, clear of the face, still on the line of sight */
const EYE_CLEAR = 0.03;
/** near plane as a share of the reach, and at most */
const NEAR = { share: 0.02, most: 0.1 };
/** share of the way to a wall the camera stays at */
const SHORT = 0.9;

export const nextMode = (mode: ViewMode): ViewMode => VIEW_MODES[(VIEW_MODES.indexOf(mode) + 1) % VIEW_MODES.length]!;

/** where it looks, from yaw (0 is +z, positive to the left) and pitch (positive up) */
export const lookWay = (yaw: number, pitch: number, out = new Vector3()): Vector3 =>
  out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** where the camera stands behind `middle`; `reach` scales with the size of who is played */
export function shoulderSpot(middle: Vector3, way: Vector3, reach: number, pivot: Vector3, out: Vector3, raised = 0, eye = middle): void {
  const share = (part: keyof typeof THIRD) => reach * MathUtils.lerp(THIRD[part], AIMED[part], raised);
  const right = new Vector3(-way.z, 0, way.x).normalize();
  pivot.copy(middle).lerp(eye, raised).addScaledVector(right, share('aside'));
  pivot.y += share('up');
  out.copy(pivot).addScaledVector(way, -share('back'));
}

export interface Subject {
  /** the middle of its trunk */
  center: Vector3;
  /** where its eyes are, looking along `way` */
  eye: (out: Vector3, way: Vector3) => Vector3;
  /** how far off it is looked at, meters */
  reach: number;
  /** of one aiming: the eye that looks along the sights, and the share of the view left */
  sights?: { eye: Vector3; zoom: number } | null;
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
  const { fov } = camera;
  /** how far the view has gone to the sights, 0..1, and where they were last */
  let raised = 0;
  const sighted = { eye: new Vector3(), zoom: 1 };
  const setLens = (wantedNear: number, wantedFov: number): void => {
    if (camera.near === wantedNear && camera.fov === wantedFov) return;
    camera.near = wantedNear;
    camera.fov = wantedFov;
    camera.updateProjectionMatrix();
  };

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
        raised = 0;
        setLens(near, fov);
      } else lock();
      return mode;
    },
    unlock,
    /** puts the camera where the mode has it; in the view mode the orbit controls do */
    update({ center, eye, reach, sights }: Subject, seconds: number): void {
      if (mode === 'view') return;
      raised = MathUtils.clamp(raised + (sights ? RAISE : -RAISE) * seconds, 0, 1);
      if (sights) {
        sighted.eye.copy(sights.eye);
        sighted.zoom = sights.zoom;
      }
      lookWay(yaw, pitch, way);
      if (mode === 'first') {
        eye(spot, way);
        if (raised > 0) spot.lerp(back.copy(sighted.eye).addScaledVector(way, EYE_CLEAR), raised);
      } else {
        shoulderSpot(center, way, reach, pivot, spot, raised, raised > 0 ? sighted.eye : center);
        // never behind a wall or under the ground
        const length = back.subVectors(spot, pivot).length();
        back.normalize();
        const hit = world.castRay(new rapier.Ray(pivot, back), length, true, undefined, undefined, undefined, undefined, isWorld);
        if (hit) spot.copy(pivot).addScaledVector(back, hit.timeOfImpact * SHORT);
      }
      setLens(Math.min(NEAR.most, reach * NEAR.share), fov * MathUtils.lerp(1, sighted.zoom, raised));
      // through the sights there is no other mark
      crosshair.style.display = mode === 'first' && raised > 0.5 ? 'none' : '';
      camera.position.copy(spot);
      camera.lookAt(pivot.copy(spot).add(way));
    },
  };
}
