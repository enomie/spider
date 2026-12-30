/** The body editor: shapes and paints body nets in the pose they are made in, and plays the figures in motion. */
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  DirectionalLight, GridHelper, Group, HemisphereLight, PerspectiveCamera, Scene, Timer, Vector3, WebGPURenderer,
} from 'three/webgpu';
import { language, t } from '../app/i18n';
import { watchDeviceLoss } from '../app/device-loss';
import { createPageMenu } from '../app/page-menu';
import { partFileName, toVariantName, type HumanoidPart } from '../app/part-variants';
import { loadFigureColors, saveFigureColors } from '../app/figure-colors';
import { parseBodyFile, writeBodyFile } from '../core/skeleton/body-file';
import type { BodyNet, BodyNetPoint, BodyTriangle } from '../core/skeleton/body-net';
import { createMeshEditSession } from '../mesh-edit/mesh-edit-session';
import { createSkeletonVisual, TIGER_FLUSH_JOINTS } from '../render/skeleton/skeleton-visual';
import type { BodyColor, FigureColor, StatusState } from '../shared/skeleton/body-palette';
import { createBodyNetRules } from './body-net-rules';
import { createNetMesh } from './net-mesh';
import { paintBodyNet } from './paint';
import { createPanel, type ShownPart } from './panel';
import { createPreview, type Movement } from './preview';
import { createSubjects, type Figure, type Subject } from './subjects';
import { LOOKS, readViewLink } from './view-link';
import './style.css';

/** nails instead of claws */
const BARE_HANDS = { bone: 0x7a6a60, joint: 0x3a2f2a, hasClaws: false, iris: 0x4a2c17 };

const host = document.getElementById('app')!;
document.documentElement.lang = language;
document.title = t('editor.title');
createPageMenu(document.body, 'editor');

const subjects = createSubjects();
let subject = subjects[0]!;
const link = readViewLink(window.location.search);
/** the variant each part was last looked at in */
const variants: Record<HumanoidPart, string> = { head: '', torso: '', legs: '' };

const renderer = new WebGPURenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
host.append(renderer.domElement);
watchDeviceLoss(renderer);
await renderer.init();

const scene = new Scene();
const camera = new PerspectiveCamera(40, 1, 0.02, 100);
const controls = new OrbitControls(camera, renderer.domElement);

const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(3, 5, 2);
const grid = new GridHelper(4, 20, 0x666666, 0x444444);
const anchor = new Group();
const floor = new GridHelper(400, 400, 0x666666, 0x444444);
floor.visible = false;
scene.add(new HemisphereLight(0xffffff, 0x555566, 1.6), sun, grid, floor, anchor);

/** all parts of the humanoid solid, to look at; nothing is edited then */
let isWhole = false;

const body = createNetMesh();
anchor.add(body.mesh);
let figureColors = loadFigureColors();
/** what the status light shows */
let status: StatusState = 'full';
const draw = (): void => body.draw(subject.net, figureColors);
/** what else belongs to the figure: the other parts seen through, and the tiger's eyes */
let around: { dispose(): void; setStatus?(state: StatusState): void }[] = [];

const showSubject = (): void => {
  for (const item of around) item.dispose();
  around = subjects
    .filter((other) => other.part !== subject.part && other.figure === subject.figure && other.variant === variants[other.part!])
    .map((other) => {
      const ghost = createNetMesh(!isWhole);
      ghost.draw(other.net, figureColors);
      ghost.setStatus(status);
      anchor.add(ghost.mesh);
      return ghost;
    });
  // the humanoid's eyes are part of its head
  if (subject.figure !== 'humanoid') {
    const eyes = createSkeletonVisual(subject.bind.segments, subject.figure === 'chimpanzee' ? BARE_HANDS : undefined, subject.figure === 'tiger' ? TIGER_FLUSH_JOINTS : []);
    eyes.showBones(false);
    eyes.update(subject.bind.poses);
    anchor.add(eyes.root);
    around.push(eyes);
  }
  draw();
};

/** several nets as one */
const joinNets = (nets: readonly BodyNet[]): BodyNet => {
  let base = 0;
  const triangles = nets.flatMap((net) => {
    const shifted = net.triangles.map(([a, b, c, color]) => [a + base, b + base, c + base, color] as const);
    base += net.points.length;
    return shifted;
  });
  return { points: nets.flatMap((net) => net.points), triangles };
};

const heightsOf = (items: readonly Subject[]): number[] => items.flatMap((item) => item.net.points.map(({ p }) => p[1]));

/** what the humanoid wears: each part in the variant last looked at */
const wornParts = (): Subject[] => subjects.filter((item) => item.part && item.variant === variants[item.part]);

/** the camera on what is edited, or on the whole figure */
const frameSubject = (): void => {
  const shown = isWhole ? wornParts() : [subject];
  const heights = heightsOf(shown);
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  const isAnimal = subject.figure === 'tiger' || subject.figure === 'gecko';
  controls.target.set(0, isAnimal ? -0.2 : (low + high) / 2, isAnimal ? 0.2 : 0);
  // a torso with its arms out is wider than it is high
  const width = 2 * Math.max(...shown.flatMap((item) => item.net.points.map(({ p }) => p[0])));
  const distance = isAnimal ? 4.3 : Math.max(1.2, Math.max(high - low, width) * 2.2);
  camera.position.set(0.83, 0.23, 0.55).normalize().multiplyScalar(distance).add(controls.target);
  grid.position.y = Math.min(...heightsOf(subjects.filter((other) => other.figure === subject.figure)));
  controls.update();
};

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
  // the humanoid moves as a whole, in the parts last looked at, saved or not
  const worn = subject.figure !== 'humanoid' ? [subject] : wornParts();
  const next = movement && (await createPreview(subject.figure, joinNets(worn.map((item) => item.net)), subject.bind, movement, figureColors));
  if (wanted !== movement) {
    next?.dispose();
    return;
  }
  const wasShaping = preview === undefined;
  preview?.dispose();
  preview = next;
  preview?.setStatus(status);
  anchor.visible = grid.visible = !preview;
  floor.visible = preview !== undefined;
  if (preview) {
    scene.add(preview.root);
    preview.update(0);
    controls.target.copy(preview.center);
    // from the side; a wall is looked at from behind the one climbing it, so it does not cover them
    camera.position.copy(preview.center).add(movement === 'climb' ? new Vector3(3.2, 1.2, -3.6) : new Vector3(4.5, 1.2, 0.5));
  } else {
    camera.position.copy(shapeView.position);
    controls.target.copy(shapeView.target);
  }
  // no editing while it moves
  if (wasShaping !== !preview) session.retarget();
};

const save = (): void => {
  let name = subject.of;
  if (subject.part) {
    // under another name it is a further variant of the part
    const typed = window.prompt(t('editor.variant.ask'), subject.variant);
    if (typed === null) return;
    name = partFileName(subject.part, toVariantName(typed));
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([writeBodyFile(subject.net, subject.bind.segments, subject.of)], { type: 'application/json' }));
  link.download = `${name}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  subject.saved = subject.net;
};

const load = async (file: File): Promise<void> => {
  const target = subject;
  if (target.net !== target.saved && !window.confirm(t('editor.discard'))) return;
  try {
    target.net = target.saved = parseBodyFile(await file.text(), target.bind.segments, target.of);
  } catch (error) {
    console.error(error);
    window.alert(t('editor.loadFailed'));
    return;
  }
  showSubject();
  session.forget(() => true, true);
};

const choose = (figure: Figure, shown: ShownPart, variant?: string): void => {
  const whole = figure === 'humanoid' && shown === 'whole';
  // the whole figure keeps the part edited before at hand
  const part = shown === 'whole' ? (subject.part ?? 'head') : shown;
  const chosen = variant ?? variants[part];
  variants[part] = chosen;
  const next = subjects.find((other) => other.figure === figure && (figure !== 'humanoid' || (other.part === part && other.variant === chosen)))!;
  if (next === subject && whole === isWhole) return;
  isWhole = whole;
  if (preview) void show(undefined);
  subject = next;
  showSubject();
  frameSubject();
  // undo steps belong to the net they were made on
  session.forget(() => true, true);
  session.retarget();
};

const wear = (part: HumanoidPart, variant: string): void => {
  if (part === subject.part) {
    choose(subject.figure, isWhole ? 'whole' : part, variant);
    return;
  }
  variants[part] = variant;
  showSubject();
};

// the panel asks for the session only once it is used
const panel = createPanel(host, () => session, {
  choose,
  wear,
  variants: (part: HumanoidPart) => subjects.filter((other) => other.part === part).map((other) => other.variant),
  variantOf: (part: HumanoidPart) => variants[part],
  figureColors: () => figureColors,
  setFigureColor: (name: FigureColor, shade: number) => {
    figureColors = { ...figureColors, [name]: shade };
    saveFigureColors(figureColors);
    // the other parts wear them too; the selection stays
    showSubject();
    session.refresh();
  },
  setStatus: (next) => {
    status = next;
    body.setStatus(next);
    for (const item of around) item.setStatus?.(next);
    preview?.setStatus(next);
  },
  show: (movement) => void show(movement),
  pause: (next) => {
    isPaused = next;
  },
  save,
  load: (file) => void load(file),
});
const session = createMeshEditSession<BodyNetPoint, BodyTriangle, BodyNet, BodyColor>({
  // those of the subject at hand
  rules: {
    ...createBodyNetRules(subject.bind.segments),
    mixedPoint: (position, sources, onCentre) => createBodyNetRules(subject.bind.segments).mixedPoint(position, sources, onCentre),
  },
  read: () => (preview || link.isBare || isWhole ? null : subject.net),
  paint: { initialBrush: 'black', canPaint: () => true, paint: paintBodyNet },
  write: (next) => {
    subject.net = next;
    draw();
  },
  // the whole figure is only looked at: no wireframe on the part edited before
  geometry: () => (isWhole ? null : body.mesh.geometry),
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
showSubject();
frameSubject();
session.retarget();
if (link.figure && subjects.some((item) => item.figure === link.figure && (!item.part || (item.part === link.part && item.variant === link.variant)))) {
  choose(link.figure, link.part, link.variant);
  panel.choose(link.figure, link.part);
}
if (link.look) {
  const distance = link.distance ?? camera.position.distanceTo(controls.target);
  camera.position.fromArray(LOOKS[link.look]).normalize().multiplyScalar(distance).add(controls.target);
  controls.update();
}

// nothing is saved yet: ask before the work is lost
window.addEventListener('beforeunload', (event) => {
  if (subjects.some((item) => item.net !== item.saved)) event.preventDefault();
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
