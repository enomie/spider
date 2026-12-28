/** The body editor: shapes and paints the body net of the tiger in its rest pose, and plays it in motion. */
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, GridHelper, Group,
  HemisphereLight, Mesh, MeshStandardNodeMaterial, PerspectiveCamera, Scene, Timer, Vector3, WebGPURenderer,
} from 'three/webgpu';
import { language, t } from '../app/i18n';
import { bindTiger, loadTigerBody } from '../app/body-library';
import { parseBodyFile, writeBodyFile } from '../core/skeleton/body-file';
import type { BodyNet, BodyNetPoint, BodyTriangle } from '../core/skeleton/body-net';
import { createMeshEditSession } from '../mesh-edit/mesh-edit-session';
import { createSkeletonVisual, TIGER_FLUSH_JOINTS } from '../render/skeleton/skeleton-visual';
import { BODY_PALETTE, type BodyColor } from '../shared/skeleton/body-palette';
import { createBodyNetRules } from './body-net-rules';
import { netPositions } from './net-geometry';
import { paintBodyNet } from './paint';
import { createPanel } from './panel';
import { createPreview, type Movement } from './preview';
import './style.css';

const host = document.getElementById('app')!;
document.documentElement.lang = language;
document.title = t('editor.title');

const bind = bindTiger();
const { segments } = bind;
let net: BodyNet = loadTigerBody(bind);
/** the net as last saved or loaded */
let saved = net;

const renderer = new WebGPURenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
host.append(renderer.domElement);
await renderer.init();

const scene = new Scene();
const camera = new PerspectiveCamera(40, 1, 0.02, 100);
camera.position.set(3.6, 0.8, 2.4);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.2, 0.2);
controls.update();

const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(3, 5, 2);
const grid = new GridHelper(4, 20, 0x666666, 0x444444);
grid.position.y = Math.min(...net.points.map(({ p }) => p[1]));
const anchor = new Group();
const floor = new GridHelper(400, 400, 0x666666, 0x444444);
floor.visible = false;
scene.add(new HemisphereLight(0xffffff, 0x555566, 1.6), sun, grid, floor, anchor);

const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: DoubleSide });
const body = new Mesh(new BufferGeometry(), material);
anchor.add(body);
// the eyes, so the head is shaped around them
const eyes = createSkeletonVisual(segments, undefined, TIGER_FLUSH_JOINTS);
eyes.showBones(false);
eyes.update(bind.poses);
anchor.add(eyes.root);

/** the same number of triangles rewrites the geometry, else it is replaced */
const draw = (): void => {
  const positions = netPositions(net);
  const current = body.geometry.getAttribute('position') as BufferAttribute | undefined;
  if (current?.array.length === positions.length) {
    current.copyArray(positions);
    current.needsUpdate = true;
  } else {
    body.geometry.dispose();
    body.geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  }
  const color = new Color();
  body.geometry.setAttribute(
    'color',
    new Float32BufferAttribute(
      net.triangles.flatMap(([, , , name]) => {
        color.setHex(BODY_PALETTE[name]);
        // both faces of a stored triangle, three corners each
        return Array.from({ length: 6 }, () => [color.r, color.g, color.b]).flat();
      }),
      3,
    ),
  );
  body.geometry.computeVertexNormals();
  // picking rays use the bounds
  body.geometry.computeBoundingSphere();
};
draw();

let preview: Awaited<ReturnType<typeof createPreview>> | undefined;
/** the movement asked for last, so a slow start of an earlier one is dropped */
let wanted: Movement | undefined;
let isPaused = false;
const shapeView = { position: new Vector3(), target: new Vector3() };

const show = async (movement: Movement | undefined): Promise<void> => {
  if (wanted === undefined && movement !== undefined) {
    shapeView.position.copy(camera.position);
    shapeView.target.copy(controls.target);
  }
  wanted = movement;
  const next = movement && (await createPreview(net, bind, movement));
  if (wanted !== movement) {
    next?.dispose();
    return;
  }
  const wasShaping = preview === undefined;
  preview?.dispose();
  preview = next;
  anchor.visible = grid.visible = !preview;
  floor.visible = preview !== undefined;
  if (preview) {
    scene.add(preview.root);
    preview.update(0);
    controls.target.copy(preview.center);
    camera.position.copy(preview.center).add(new Vector3(4.5, 1.2, 0.5));
  } else {
    camera.position.copy(shapeView.position);
    controls.target.copy(shapeView.target);
  }
  // no editing while it moves
  if (wasShaping !== !preview) session.retarget();
};

const save = (): void => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([writeBodyFile(net, segments)], { type: 'application/json' }));
  link.download = 'tiger.json';
  link.click();
  URL.revokeObjectURL(link.href);
  saved = net;
};

const load = async (file: File): Promise<void> => {
  if (net !== saved && !window.confirm(t('editor.discard'))) return;
  try {
    net = saved = parseBodyFile(await file.text(), segments);
  } catch (error) {
    console.error(error);
    window.alert(t('editor.loadFailed'));
    return;
  }
  draw();
  session.forget(() => true, true);
};

// the panel asks for the session only once it is used
const panel = createPanel(host, () => session, {
  show: (movement) => void show(movement),
  pause: (next) => {
    isPaused = next;
  },
  save,
  load: (file) => void load(file),
});
const session = createMeshEditSession<BodyNetPoint, BodyTriangle, BodyNet, BodyColor>({
  rules: createBodyNetRules(segments),
  read: () => (preview ? null : net),
  paint: { initialBrush: 'black', canPaint: () => true, paint: paintBodyNet },
  write: (next) => {
    net = next;
    draw();
  },
  geometry: () => body.geometry,
  anchor,
  scene,
  camera,
  canvas: renderer.domElement,
  orbitPivot: controls.target,
  setOrbitEnabled: (isEnabled) => {
    controls.enabled = isEnabled;
  },
  onChange: () => panel.sync(),
});
session.retarget();

// nothing is saved yet: ask before the work is lost
window.addEventListener('beforeunload', (event) => {
  if (net !== saved) event.preventDefault();
});

const resize = (): void => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
};
window.addEventListener('resize', resize);
resize();

const timer = new Timer();
const behind = new Vector3();
void renderer.setAnimationLoop((now) => {
  timer.update(now);
  if (preview && !isPaused) {
    preview.update(timer.getDelta());
    // the camera goes along
    behind.subVectors(preview.center, controls.target);
    camera.position.add(behind);
    controls.target.add(behind);
  }
  controls.update();
  session.frame();
  renderer.render(scene, camera);
});
