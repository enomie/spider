/** Here, not in the app, because the plant system imports nothing from outside its folder. */
import type { PerspectiveCamera } from 'three';

/** keeps the picture filling the window */
export function fitToWindow(renderer: { setSize(width: number, height: number): void }, camera: PerspectiveCamera): void {
  const resize = (): void => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();
}
