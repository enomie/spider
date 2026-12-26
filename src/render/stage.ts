import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MAX_PIXEL_RATIO = 2;
const SHADOW_HALF_SIZE = 12;

/** Renderer, camera, lights and orbit controls, filling `host`. */
export async function createStage(host: HTMLElement) {
  const renderer = new WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.shadowMap.enabled = true;
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x9fb4c7);

  const camera = new PerspectiveCamera(45, 1, 0.05, 200);
  camera.position.set(1.5, 2.6, -4.5); // behind the creature, so forward leads to the course
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.32, 0);
  controls.update();

  const sun = new DirectionalLight(0xffffff, 2.5);
  sun.position.set(4, 8, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_HALF_SIZE,
    right: SHADOW_HALF_SIZE,
    top: SHADOW_HALF_SIZE,
    bottom: -SHADOW_HALF_SIZE,
  });
  scene.add(sun, new HemisphereLight(0xdde8ff, 0x4a4438, 1.2));

  const resize = (): void => {
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const sunOffset = sun.position.clone();
  const shift = new Vector3();
  scene.add(sun.target);
  /** Keeps camera and shadows with a moving point, leaving the orbit angle as the user set it. */
  const follow = (point: Vector3): void => {
    shift.subVectors(point, controls.target);
    camera.position.add(shift);
    controls.target.add(shift);
    sun.target.position.copy(controls.target);
    sun.position.copy(controls.target).add(sunOffset);
    controls.update();
  };

  return { renderer, scene, camera, controls, follow };
}
