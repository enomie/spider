import '../style.css';
import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { language, t } from '../app/i18n';
import { blockBrowserControls } from '../app/browser-controls';
import { createAim } from '../app/aim';
import { createKeyboard } from '../app/keyboard';
import { createToolbar } from '../app/toolbar';
import { createSurface } from '../core/surface';
import { createAimMarker } from '../render/aim-marker';
import { createStage } from '../render/stage';
import { GRAVITY } from '../shared/constants';
import { createForest } from '../world/forest';
import { createMeadow } from '../world/meadow';
import { createObstacleCourse } from '../world/obstacle-course';
import { createTerrain, useTerrain } from '../world/terrain';
import { createPosePanel } from './app/pose-panel';
import { createLocomotion } from './core/locomotion';
import { buildSkeleton, resize, type JointAngles, type Proportions } from './core/skeleton';
import { createSkeletonVisual } from './render/skeleton-visual';
import { createTiger, TIGER } from './shared/tiger';
import { TIGER_RUN } from './shared/tiger-gaits';
import { TEST_OBSTACLES } from './world/test-obstacles';

/** first view: from the side, a little ahead */
const CAMERA = new Vector3(4.2, 1.5, 1.6);
const TARGET = new Vector3(0, 0.65, 0.25);
/** the view follows the middle of the body, this far ahead of its root at the hips, meters */
const MIDDLE = 0.5;
/** how far below its start the ground is looked for */
const PROBE_DEPTH = 4;
/** seconds per simulation step, and the most that are caught up after a pause */
const TICK = 1 / 60;
const MAX_TICKS = 5;

function setDocumentTexts(): void {
  document.documentElement.lang = language;
  document.title = t('tiger.title');
}

async function boot(): Promise<void> {
  setDocumentTexts();
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!);
  const groundAt = useTerrain();
  const terrain = createTerrain(RAPIER, world, stage.scene);
  const forest = createForest(RAPIER, world, groundAt, stage.renderer);
  const meadow = createMeadow(groundAt);
  const obstacles = createObstacleCourse(RAPIER, world, groundAt, TEST_OBSTACLES);
  stage.scene.add(forest.root, meadow.root, obstacles);
  stage.camera.position.copy(CAMERA);
  stage.controls.target.copy(TARGET);
  stage.start(groundAt(0, 0));

  const surface = createSurface(RAPIER, world);
  const hit = new Vector3();
  /** first surface below, else the terrain itself: beyond the colliders there is only that */
  const probe = (x: number, z: number, from: number): number =>
    surface.cast(new Vector3(x, from, z), new Vector3(x, from - PROBE_DEPTH, z), hit) ? hit.y : groundAt(x, z);
  world.step(); // makes the colliders visible to ray casts

  let visual: ReturnType<typeof createSkeletonVisual> | null = null;
  let tiger: ReturnType<typeof createLocomotion> | undefined;
  let shown = '';
  let posed: JointAngles = {};
  let back = 1;
  let run: number = TIGER_RUN.speed;
  const show = (angles: JointAngles, proportions: Proportions, backMotion = 1, runSpeed: number = TIGER_RUN.speed): void => {
    run = runSpeed;
    tiger?.setRunSpeed(run);
    posed = angles;
    back = backMotion;
    tiger?.setBackMotion(back);
    // only new proportions need new shapes and a new walk
    if (shown === JSON.stringify(proportions)) return;
    shown = JSON.stringify(proportions);
    const definition = resize(createTiger(proportions.neckSegments), proportions);
    const segments = buildSkeleton(definition);
    const at = tiger ? tiger.position : new Vector3(0, 0, -0.5);
    visual?.dispose();
    visual = createSkeletonVisual(segments);
    stage.scene.add(visual.root);
    tiger = createLocomotion(definition, segments, probe, new Vector3(at.x, groundAt(at.x, at.z), at.z), surface);
    tiger.setBackMotion(back);
    tiger.setRunSpeed(run);
  };
  show({}, { size: 1, legs: 1, trunk: 1 });
  const walker = () => tiger!;
  terrain.onShift((dx, dz) => {
    walker().shift(dx, dz);
    // the terrain moves their colliders
    obstacles.position.x -= dx;
    obstacles.position.z -= dz;
    stage.move(dx, dz);
  });

  const hud = document.querySelector<HTMLElement>('#hud')!;
  const panel = createPosePanel(document.body, TIGER, show);
  // a slider that kept the focus would swallow the arrow keys
  document.addEventListener('change', (event) => (event.target as HTMLElement).blur());
  blockBrowserControls(() => true);
  const aim = createAim(RAPIER, world, stage.renderer.domElement);
  const marker = createAimMarker();
  stage.scene.add(marker.mesh);
  let isSpaceHeld = false;
  const keyboard = createKeyboard(
    {
      Space: () => {
        isSpaceHeld = true;
        walker().charge();
      },
    },
    {
      Space: () => {
        if (!isSpaceHeld) return;
        isSpaceHeld = false;
        const at = aim.read(stage.camera);
        walker().release(at?.point, at?.normal);
      },
    },
    () => {
      isSpaceHeld = false;
      walker().cancelCharge();
    },
  );
  createToolbar(
    hud,
    () => {
      setDocumentTexts();
      panel.relabel();
    },
    panel.toggle,
  );

  let last = performance.now();
  let pending = 0;
  const focus = new Vector3();
  void stage.renderer.setAnimationLoop((now: number) => {
    pending = Math.min(pending + Math.max(0, now - last) / 1000, MAX_TICKS * TICK);
    last = now;
    const { x, z } = walker().position;
    forest.update(x, z);
    meadow.update(x, z);
    terrain.update(x, z);
    // ray casts see new colliders only after a step: without it the trees are not there to climb
    world.step();
    const input = keyboard.read(stage.camera);
    for (; pending >= TICK; pending -= TICK) walker().update(TICK, input);
    visual!.update(walker().pose(posed));
    const target = walker().isAirborne ? null : aim.read(stage.camera);
    marker.update(target, target !== null && walker().canJump(target.point, target.normal));
    focus.copy(walker().position);
    focus.x += Math.sin(walker().heading) * MIDDLE;
    focus.z += Math.cos(walker().heading) * MIDDLE;
    focus.y += TARGET.y - TIGER.rootHeight;
    stage.follow(focus);
    terrain.render(stage.renderer, stage.camera);
    stage.render();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
