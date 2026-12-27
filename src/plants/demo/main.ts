import {
  Box3, CircleGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardNodeMaterial, PCFShadowMap,
  PerspectiveCamera, Scene, Vector3, WebGPURenderer,
} from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRandom, growPlant, placeLeaves, placeOrgans, type PlantDefinition } from '../core';
import { createPlantField, type FieldPlant, type PlantMesh } from '../render/plant-field';
import { language, t } from './i18n';
import { createPanel } from './panel';
import './style.css';

document.documentElement.lang = language;
document.title = t('title');

const renderer = new WebGPURenderer({ antialias: true });
await renderer.init();
renderer.setPixelRatio(window.devicePixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
document.body.append(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0xdfe8ee);
scene.add(new HemisphereLight(0xffffff, 0x6b5a45, 1.6));
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

const GROUND_RADIUS = 4;
/** distance between the plants of a field */
const SPACING = 1.3;

const ground = new Mesh(new CircleGeometry(GROUND_RADIUS, 64), new MeshStandardNodeMaterial({ color: 0xa89a80, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new PerspectiveCamera(40, 1, 0.05, 100);
const controls = new OrbitControls(camera, renderer.domElement);

let plant: PlantMesh | null = null;

/** moves the camera so the whole plant is in view */
function frame(mesh: PlantMesh): void {
  const box = new Box3().setFromObject(mesh.object);
  const center = box.getCenter(new Vector3());
  const distance = box.getSize(new Vector3()).length() * 1.4 + 0.5;
  controls.target.copy(center);
  camera.position.set(0.5, 0.25, 1).setLength(distance).add(center);
  controls.update();
}

/** the plants of a field stand on a loose grid around the middle, each with its own seed */
function growField(definition: PlantDefinition, seed: number, count: number): FieldPlant[] {
  const columns = Math.ceil(Math.sqrt(count));
  // trees need more room than herbs
  const spacing = SPACING * Math.max(1, definition.shape.maxSegments * definition.shape.segmentLength / 3);
  const random = createRandom(seed);
  return Array.from({ length: count }, (_, index) => {
    const jitter = () => (count > 1 ? (random() - 0.5) * spacing * 0.6 : 0);
    const x = ((index % columns) - (columns - 1) / 2) * spacing + jitter();
    const z = (Math.floor(index / columns) - (Math.ceil(count / columns) - 1) / 2) * spacing + jitter();
    const own = seed + index;
    const nodes = growPlant(definition, own, { point: new Vector3(x, 0, z), up: new Vector3(0, 1, 0) });
    const { leafShape: shape, leafDroop: droop } = definition.settings;
    return { nodes, bark: definition.shape.bark, organs: placeOrgans(nodes, definition, own), foliage: { leaves: placeLeaves(nodes, definition, own), shape, droop } };
  });
}

/** widens ground and shadow to the size of the field */
function fitStage(mesh: PlantMesh, count: number): void {
  const size = new Box3().setFromObject(mesh.object).getSize(new Vector3());
  const reach = Math.max(GROUND_RADIUS, size.x, size.y, size.z, Math.ceil(Math.sqrt(count)) * SPACING);
  ground.scale.setScalar(reach / GROUND_RADIUS);
  sun.position.set(3, 6, 4).multiplyScalar(reach / GROUND_RADIUS);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach + 3, bottom: -reach, far: reach * 6 });
  sun.shadow.camera.updateProjectionMatrix();
}

const host = document.querySelector<HTMLElement>('#panel')!;
const readout = document.createElement('output');
createPanel(host, ({ definition, seed, count }, isReframe) => {
  plant?.dispose();
  plant = createPlantField(growField(definition, seed, count));
  scene.add(plant.object);
  fitStage(plant, count);
  if (isReframe) frame(plant);
});
host.append(readout);

const resize = (): void => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
};
window.addEventListener('resize', resize);
resize();
void renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
  // counts the shadow pass too
  const text = `${t('drawCalls')}: ${renderer.info.render.drawCalls}`;
  if (readout.textContent !== text) readout.textContent = text;
});
