import '../style.css';
import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { language, t } from '../app/i18n';
import { blockBrowserControls } from '../app/browser-controls';
import { createAim } from '../app/aim';
import { createKeyboard } from '../app/keyboard';
import { createToolbar } from '../app/toolbar';
import { createAimMarker } from '../render/aim-marker';
import { createStage } from '../render/stage';
import { GRAVITY } from '../shared/constants';
import { createForest } from '../world/forest';
import { createMeadow } from '../world/meadow';
import { createObstacleCourse } from '../world/obstacle-course';
import { createTerrain, useTerrain } from '../world/terrain';
import { createPosePanel, type AnimalName, type PanelAnimal } from './app/pose-panel';
import { createLocomotion } from './core/locomotion';
import { buildSkeleton, computePose, levelPitch, measureGroundOffset, resize, type JointAngles, type Proportions } from './core/skeleton';
import { createPhysicsView } from './render/physics-view';
import { createSkeletonVisual } from './render/skeleton-visual';
import { GECKO } from './shared/gecko';
import { createTiger, TIGER } from './shared/tiger';
import { TIGER_RUN } from './shared/tiger-gaits';
import { TEST_OBSTACLES } from './world/test-obstacles';
import { TIGER_MOTION } from './shared/tiger-motion';

/** first view: from the side, a little ahead */
const CAMERA = new Vector3(4.2, 1.5, 1.6);
const TARGET = new Vector3(0, 0.65, 0.25);
/** the gecko stands on the low platform, clear of the grass: place on the course, and the view of it from there */
const PERCH = new Vector3(4, 0.8, 4);
const CLOSE_UP = new Vector3(0.42, 0.22, 0.2);
const GECKO_COLORS = { bone: 0x6d8fa8, joint: 0x2f4456 };
const PANEL_ANIMALS: Record<AnimalName, PanelAnimal> = {
  tiger: { name: 'tiger', definition: TIGER, isWalking: true, hasNeckSegments: true },
  gecko: { name: 'gecko', definition: GECKO, isWalking: false, hasNeckSegments: false },
};
/** seconds per simulation step, and the most that are caught up after a pause */
const TICK = 1 / 60;
const MAX_TICKS = 5;

function setDocumentTexts(animal: AnimalName): void {
  document.documentElement.lang = language;
  document.title = t(`animals.${animal}`);
}

async function boot(): Promise<void> {
  setDocumentTexts('tiger');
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

  world.step(); // makes the colliders visible to ray casts

  const physics = createPhysicsView(RAPIER, world);
  stage.scene.add(physics.root);

  let visual: ReturnType<typeof createSkeletonVisual> | null = null;
  let tiger: ReturnType<typeof createLocomotion> | undefined;
  let shown = '';
  let posed: JointAngles = {};
  let back = 1;
  let run: number = TIGER_RUN.speed;
  let animal: AnimalName = 'tiger';
  /** of an animal that does not move yet: its skeleton, and where it stands */
  let standing: { segments: ReturnType<typeof buildSkeleton>; rootHeight: number; pitch: number } | null = null;
  const perch = new Vector3();
  const placePerch = () => perch.set(PERCH.x + obstacles.position.x, PERCH.y + groundAt(PERCH.x, PERCH.z), PERCH.z + obstacles.position.z);
  const standingPose = () => {
    const { segments, rootHeight, pitch } = standing!;
    const origin = new Vector3(perch.x, perch.y + rootHeight, perch.z);
    const poses = computePose(segments, posed, origin, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
    const lift = measureGroundOffset(segments, poses, () => perch.y);
    for (const pose of poses) for (const point of [pose.start, pose.end]) point.y += lift;
    return poses;
  };
  const show = (angles: JointAngles, proportions: Proportions, backMotion = 1, runSpeed: number = TIGER_RUN.speed): void => {
    run = runSpeed;
    tiger?.setRunSpeed(run);
    posed = angles;
    back = backMotion;
    tiger?.setBackMotion(back);
    // only new proportions need new shapes and a new walk
    const shape = JSON.stringify([animal, proportions]);
    if (shown === shape) return;
    shown = shape;
    if (animal === 'gecko') {
      const definition = resize(GECKO, proportions);
      const segments = buildSkeleton(definition);
      standing = { segments, rootHeight: definition.rootHeight, pitch: levelPitch(segments) };
      visual?.dispose();
      visual = createSkeletonVisual(segments, GECKO_COLORS);
      stage.scene.add(visual.root);
      tiger = undefined;
      return;
    }
    standing = null;
    const definition = resize(createTiger(proportions.neckSegments), proportions);
    const segments = buildSkeleton(definition);
    const at = tiger ? tiger.position : new Vector3(0, 0, -0.5);
    visual?.dispose();
    visual = createSkeletonVisual(segments);
    stage.scene.add(visual.root);
    tiger = createLocomotion({ rapier: RAPIER, world, definition, animal: TIGER_MOTION, segments, position: new Vector3(at.x, groundAt(at.x, at.z), at.z) });
    tiger.setBackMotion(back);
    tiger.setRunSpeed(run);
    tiger.setDebug(physics.root.visible);
  };
  show({}, { size: 1, legs: 1, trunk: 1 });
  const walker = () => tiger;
  terrain.onShift((dx, dz) => {
    walker()?.shift(dx, dz);
    // the terrain moves their colliders
    obstacles.position.x -= dx;
    obstacles.position.z -= dz;
    stage.move(dx, dz);
  });

  const hud = document.querySelector<HTMLElement>('#hud')!;
  const toggleDebug = () => {
    if (!walker()) return;
    physics.root.visible = !physics.root.visible;
    walker()!.setDebug(physics.root.visible);
  };
  /** takes the chosen animal onto the stage and the camera to it */
  const pick = (name: AnimalName): PanelAnimal => {
    animal = name;
    posed = {};
    physics.root.visible = false;
    marker.mesh.visible = false;
    show({}, { size: 1, legs: 1, trunk: 1 });
    setDocumentTexts(animal);
    if (standing) {
      placePerch();
      stage.controls.target.copy(perch).y += standing.rootHeight;
      stage.camera.position.copy(stage.controls.target).add(CLOSE_UP);
    } else {
      stage.controls.target.copy(walker()!.center);
      stage.camera.position.copy(stage.controls.target).add(CAMERA).sub(TARGET);
    }
    return PANEL_ANIMALS[name];
  };
  const panel = createPosePanel(document.body, PANEL_ANIMALS.tiger, pick, show, toggleDebug);
  // a slider that kept the focus would swallow the arrow keys
  document.addEventListener('change', (event) => (event.target as HTMLElement).blur());
  blockBrowserControls(() => true);
  const aim = createAim(RAPIER, world, stage.renderer.domElement);
  const marker = createAimMarker();
  stage.scene.add(marker.mesh);
  let isSpaceHeld = false;
  const keyboard = createKeyboard(
    {
      KeyV: toggleDebug,
      Space: () => {
        isSpaceHeld = true;
        walker()?.charge();
      },
    },
    {
      Space: () => {
        if (!isSpaceHeld) return;
        isSpaceHeld = false;
        const at = aim.read(stage.camera);
        walker()?.release(at?.point, at?.normal);
      },
    },
    () => {
      isSpaceHeld = false;
      walker()?.cancelCharge();
    },
  );
  createToolbar(
    hud,
    () => {
      setDocumentTexts(animal);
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
    const tiger = walker();
    if (standing) placePerch();
    const { x, z } = tiger ? tiger.position : perch;
    forest.update(x, z);
    meadow.update(x, z);
    terrain.update(x, z);
    // ray casts see new colliders only after a step: without it the trees are not there to climb
    world.step();
    const input = keyboard.read(stage.camera);
    if (tiger) {
      for (; pending >= TICK; pending -= TICK) tiger.update(TICK, input);
      visual!.update(
        tiger.pose(posed),
        tiger.paws.filter((paw) => paw.isGripping).map((paw) => ({ toes: paw.chain.toes, into: paw.normal.clone().negate() })),
      );
      physics.update(tiger);
      const target = tiger.isAirborne ? null : aim.read(stage.camera);
      marker.update(target, target !== null && tiger.canJump(target.point, target.normal));
      focus.copy(tiger.center);
      focus.y += TARGET.y - TIGER.rootHeight;
    } else {
      pending = 0;
      visual!.update(standingPose());
      focus.copy(perch).y += standing!.rootHeight;
    }
    stage.follow(focus);
    terrain.render(stage.renderer, stage.camera);
    stage.render();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
