import '../style.css';
import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { language, t } from '../app/i18n';
import { blockBrowserControls } from '../app/browser-controls';
import { createAim } from '../app/aim';
import { createKeyboard } from '../app/keyboard';
import { createToolbar } from '../app/toolbar';
import { createAimMarker } from '../render/aim-marker';
import { createStage } from '../render/stage';
import { createSurface } from '../core/surface';
import { GRAVITY } from '../shared/constants';
import { createForest } from '../world/forest';
import { createMeadow } from '../world/meadow';
import { createObstacleCourse } from '../world/obstacle-course';
import { createTerrain, useTerrain } from '../world/terrain';
import { createPosePanel, type AnimalName, type PanelAnimal } from './app/pose-panel';
import { createGecko } from './core/gecko-walker';
import { createLocomotion } from './core/locomotion';
import { createUpright } from './core/upright';
import { buildSkeleton, resize, type JointAngles, type Proportions, type Segment, type SegmentPose } from './core/skeleton';
import { createQuadrupedRise, findStand } from './core/quadruped-rise';
import { createUprightRise, findUprightStand } from './core/upright-rise';
import { createSkeletonRagdoll } from './core/skeleton-ragdoll';
import { createPhysicsView } from './render/physics-view';
import { createSkeletonVisual, TIGER_FLUSH_JOINTS } from './render/skeleton-visual';
import { GECKO } from './shared/gecko';
import { GECKO_MAGNIFIED } from './shared/gecko-motion';
import { CHIMPANZEE } from './shared/chimpanzee';
import { CHIMPANZEE_MOTION } from './shared/chimpanzee-motion';
import { HUMANOID } from './shared/humanoid';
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
  tiger: { name: 'tiger', definition: TIGER, isWalking: true, hasDebug: true, hasNeckSegments: true },
  gecko: { name: 'gecko', definition: GECKO, isWalking: true, hasDebug: false, hasNeckSegments: false },
  chimpanzee: { name: 'chimpanzee', definition: CHIMPANZEE, isWalking: true, hasDebug: true, hasNeckSegments: false },
  humanoid: { name: 'humanoid', definition: HUMANOID, isWalking: true, hasDebug: false, hasNeckSegments: false },
};
/** dark hide, and nails instead of claws */
const CHIMPANZEE_COLORS = { bone: 0x7a6a60, joint: 0x3a2f2a, hasClaws: false };
const HUMANOID_COLORS = { bone: 0xc8b8a6, joint: 0x5a4a40, hasClaws: false };
function setDocumentTexts(animal: AnimalName): void {
  document.documentElement.lang = language;
  document.title = t(`animals.${animal}`);
}

/** how still a ragdoll has to lie before it gets up, meters per second */
const RISE_FROM = 0.6;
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
  let shownProportions: Proportions = { size: 1, legs: 1, trunk: 1 };
  let posed: JointAngles = {};
  let back = 1;
  let run: number = TIGER_RUN.speed;
  let animal: AnimalName = 'tiger';
  let gecko: ReturnType<typeof createGecko> | undefined;
  let upright: ReturnType<typeof createUpright> | undefined;
  const perch = new Vector3();
  /** while the animal lies limp; the last two poses it walked in give the ragdoll its speed */
  let ragdoll: ReturnType<typeof createSkeletonRagdoll> | undefined;
  /** of the animal on the stage, and its size against a big one */
  let shownSegments: readonly Segment[] = [];
  let shownScale = 1;
  let walked: { poses: SegmentPose[]; before: SegmentPose[]; dt: number } = { poses: [], before: [], dt: 0 };
  /** while a four legged one gets up from there */
  let rise: ReturnType<typeof createQuadrupedRise> | undefined;
  const dropRagdoll = (): void => {
    rise = undefined;
    ragdoll?.dispose();
    ragdoll = undefined;
    walked = { poses: [], before: [], dt: 0 };
  };
  /** where a walking animal starts, or the last one stood */
  const lastSpot = new Vector3(0, 0, -0.5);
  const placePerch = () => perch.set(PERCH.x + obstacles.position.x, PERCH.y + groundAt(PERCH.x, PERCH.z), PERCH.z + obstacles.position.z);
  /** `spot` puts the animal there rather than where the last one stood */
  const show = (angles: JointAngles, proportions: Proportions, backMotion = 1, runSpeed: number = TIGER_RUN.speed, spot?: Vector3, heading = 0): void => {
    run = runSpeed;
    tiger?.setRunSpeed(run);
    posed = angles;
    back = backMotion;
    tiger?.setBackMotion(back);
    gecko?.setBackMotion(back);
    upright?.setBackMotion(back);
    upright?.setRunSpeed(run);
    // only new proportions need new shapes and a new walk
    const shape = JSON.stringify([animal, proportions]);
    if (shown === shape) return;
    shownProportions = proportions;
    shown = shape;
    dropRagdoll();
    shownScale = animal === 'gecko' ? 1 / GECKO_MAGNIFIED : 1;
    if (animal === 'humanoid') {
      const definition = resize(HUMANOID, proportions);
      const segments = buildSkeleton(definition);
      shownSegments = segments;
      const from = upright?.position ?? lastSpot;
      upright = createUpright({ rapier: RAPIER, world, definition, segments, heading, position: spot ?? new Vector3(from.x, groundAt(from.x, from.z), from.z) });
      upright.setRunSpeed(run);
      upright.setBackMotion(back);
      visual?.dispose();
      visual = createSkeletonVisual(segments, HUMANOID_COLORS);
      stage.scene.add(visual.root);
      return;
    }
    upright = undefined;
    if (animal === 'gecko') {
      const at = spot ?? (gecko ? gecko.center.clone() : placePerch().clone());
      gecko = createGecko(RAPIER, world, at, proportions, heading);
      shownSegments = gecko.segments;
      gecko.setBackMotion(back);
      visual?.dispose();
      visual = createSkeletonVisual(gecko.segments, GECKO_COLORS);
      stage.scene.add(visual.root);
      tiger = undefined;
      return;
    }
    gecko = undefined;
    const isTiger = animal === 'tiger';
    const definition = resize(isTiger ? createTiger(proportions.neckSegments) : CHIMPANZEE, proportions);
    const segments = buildSkeleton(definition);
    shownSegments = segments;
    const at = tiger ? tiger.position : lastSpot;
    visual?.dispose();
    visual = createSkeletonVisual(segments, isTiger ? undefined : CHIMPANZEE_COLORS, isTiger ? TIGER_FLUSH_JOINTS : []);
    stage.scene.add(visual.root);
    tiger = createLocomotion({ rapier: RAPIER, world, definition, animal: isTiger ? TIGER_MOTION : CHIMPANZEE_MOTION, segments, heading, position: spot ?? new Vector3(at.x, groundAt(at.x, at.z), at.z) });
    tiger.setBackMotion(back);
    tiger.setRunSpeed(run);
    tiger.setDebug(physics.root.visible);
  };
  show({}, { size: 1, legs: 1, trunk: 1 });
  /** the animal on the stage */
  const walker = () => tiger ?? gecko ?? upright!;
  const goLimp = (): void => {
    if (ragdoll || rise || !walked.poses.length) return;
    walker().cancelCharge();
    physics.root.visible = false;
    tiger?.setDebug(false);
    marker.mesh.visible = false;
    ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments: shownSegments, scale: shownScale, ...walked });
  };
  /** for trying it out: going limp, and getting up again where it lies */
  const toggleLimp = (): void => {
    if (rise) return;
    if (!ragdoll) return goLimp();
    // still on its way down
    if (ragdoll.speed > RISE_FROM) return;
    const lying = ragdoll.pose();
    const isUpright = upright !== undefined;
    const { position, heading } = (isUpright ? findUprightStand : findStand)(shownSegments, lying);
    const ground = createSurface(RAPIER, world).groundBelow(position, 0.5, 3) ?? groundAt(position.x, position.z);
    // built anew there; dropping the ragdoll first, so its bodies are not taken for ground
    shown = '';
    show(posed, shownProportions, back, run, position.setY(ground), heading);
    const pose = { segments: shownSegments, lying, standing: walker().pose(posed), ground };
    rise = isUpright ? createUprightRise(pose) : createQuadrupedRise({ ...pose, scale: shownScale });
  };
  terrain.onShift((dx, dz) => {
    walker().shift(dx, dz);
    ragdoll?.shift(dx, dz);
    rise?.shift(dx, dz);
    for (const pose of walked.poses) {
      for (const point of [pose.start, pose.end]) point.set(point.x - dx, point.y, point.z - dz);
    }
    // the terrain moves their colliders
    obstacles.position.x -= dx;
    obstacles.position.z -= dz;
    stage.move(dx, dz);
  });

  const hud = document.querySelector<HTMLElement>('#hud')!;
  const toggleDebug = () => {
    if (!tiger) return;
    physics.root.visible = !physics.root.visible;
    tiger.setDebug(physics.root.visible);
  };
  /** takes the chosen animal onto the stage and the camera to it */
  const pick = (name: AnimalName): PanelAnimal => {
    animal = name;
    posed = {};
    // the next one starts afresh, where this one stood
    const stood = (tiger ?? upright)?.position.clone();
    physics.root.visible = false;
    marker.mesh.visible = false;
    dropRagdoll();
    if (stood) lastSpot.copy(stood);
    tiger = undefined;
    upright = undefined;
    show({}, { size: 1, legs: 1, trunk: 1 });
    setDocumentTexts(animal);
    if (gecko) {
      stage.controls.target.copy(gecko.center);
      stage.camera.position.copy(stage.controls.target).add(CLOSE_UP);
    } else {
      stage.controls.target.copy(walker().center);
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
      KeyR: toggleLimp,
      Space: () => {
        if (ragdoll || rise) return;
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
      setDocumentTexts(animal);
      panel.relabel();
    },
    panel.toggle,
  );

  let last = performance.now();
  const focus = new Vector3();
  void stage.renderer.setAnimationLoop((now: number) => {
    const dt = Math.max(0, now - last) / 1000;
    last = now;
    const current = walker();
    const { x, z } = current.center;
    forest.update(x, z);
    meadow.update(x, z);
    terrain.update(x, z);
    if (ragdoll) {
      ragdoll.update(dt);
      const limp = ragdoll.pose();
      visual!.update(limp);
      // the middle of the trunk, so the view does not jump as it goes limp
      stage.follow(focus.copy(limp[1]!.start));
      terrain.render(stage.renderer, stage.camera);
      stage.render();
      return;
    }
    if (rise) {
      visual!.update(rise.update(dt));
      if (rise.isDone) rise = undefined;
      stage.follow(focus.copy(walker().center));
      terrain.render(stage.renderer, stage.camera);
      stage.render();
      return;
    }
    // ray casts see new colliders only after a step: without it the trees are not there to climb
    world.step();
    const input = keyboard.read(stage.camera);
    current.update(dt, input);
    const poses = current.pose(posed);
    // copies: the movement may reuse its vectors
    if (dt > 0) walked = { before: walked.poses, dt, poses: poses.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() })) };
    visual!.update(
      poses,
      'paws' in current ? current.paws.filter((paw) => paw.claws > 0).map((paw) => ({ toes: paw.chain.toes, into: paw.normal.clone().negate(), amount: paw.claws })) : [],
    );
    if (tiger) physics.update(tiger);
    if (current.takeImpact()) goLimp();
    const target = current.isAirborne ? null : aim.read(stage.camera);
    marker.update(target, target !== null && current.canJump(target.point, target.normal));
    // the ring as large as suits who is to jump there
    marker.mesh.scale.setScalar(gecko ? 1 / GECKO_MAGNIFIED : 1);
    focus.copy(current.center);
    if (tiger) focus.y += TARGET.y - PANEL_ANIMALS[animal].definition.rootHeight;
    stage.follow(focus);
    terrain.render(stage.renderer, stage.camera);
    stage.render();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
