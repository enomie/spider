import { HemisphereLight, MOUSE, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fog, rangeFogFactor } from 'three/tsl';
import { watchDeviceLoss } from '../app/device-loss';
import { createGodRays, createSky } from '../sky';
import { createSun, SUN_DIRECTION } from './sun';

const MAX_PIXEL_RATIO = 1.5;
/** distances from the camera where the haze begins and where it hides everything, meters */
const FOG = { near: 30, far: 300 };

/** Renderer, camera, lights and orbit controls, filling `host`. */
export async function createStage(host: HTMLElement, sunDirection = SUN_DIRECTION) {
  // reversed depth: precise from close up to the horizon, as the terrain expects
  const renderer = new WebGPURenderer({ antialias: true, reversedDepthBuffer: true });
  watchDeviceLoss(renderer);
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.shadowMap.enabled = true;
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  const sky = createSky({ sunDirection });
  scene.add(sky.object);
  scene.fogNode = fog(sky.hazeColor, rangeFogFactor(FOG.near, FOG.far));

  // nothing shows beyond the haze, so nothing is drawn there
  const camera = new PerspectiveCamera(45, 1, 0.1, FOG.far);
  camera.position.set(1.5, 2.6, -4.5); // behind the creature, so forward leads to the course
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.32, 0);
  controls.update();
  // Ctrl and Shift are held while playing: dragging must still turn the view. The controls turn on a "pan" button
  // held with one of them.
  window.addEventListener(
    'pointerdown',
    (event) => (controls.mouseButtons.LEFT = event.ctrlKey || event.shiftKey ? MOUSE.PAN : MOUSE.ROTATE),
    { capture: true },
  );

  const sun = createSun(camera, sunDirection);
  // sky light from above, ground bounce from below: weak enough to leave the shadows readable
  scene.add(new HemisphereLight(0xc4dcf5, 0x5a5040, 1.1), sun.light, sun.light.target);

  const godRays = createGodRays({ renderer, scene, camera, sunDirection });

  const resize = (): void => {
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    sun.resize();
  };
  addEventListener('resize', resize);
  resize();

  const shift = new Vector3();
  /** Keeps camera and shadows with a moving point, leaving the orbit angle as the user set it. */
  const follow = (point: Vector3, floor = -Infinity): void => {
    shift.subVectors(point, controls.target);
    camera.position.add(shift);
    controls.target.add(shift);
    controls.update();
    // looking up must not take the camera into the ground
    if (camera.position.y < floor) {
      camera.position.y = floor;
      controls.update();
    }
    sun.follow(controls.target);
  };

  /** places camera and target at the start, `ground` being the terrain height there */
  const start = (ground: number): void => {
    camera.position.y += ground;
    controls.target.y += ground;
    controls.update();
  };

  /** the floating origin moved by (x, z) */
  const move = (x: number, z: number): void => {
    for (const point of [camera.position, controls.target]) {
      point.x -= x;
      point.z -= z;
    }
  };

  return { renderer, scene, camera, controls, follow, start, move, render: () => godRays.render() };
}
