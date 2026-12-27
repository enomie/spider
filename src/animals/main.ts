import '../style.css';
import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { language, t } from '../app/i18n';
import { createToolbar } from '../app/toolbar';
import { createStage } from '../render/stage';
import { GRAVITY } from '../shared/constants';
import { createForest } from '../world/forest';
import { createMeadow } from '../world/meadow';
import { createTerrain, useTerrain } from '../world/terrain';
import { createPosePanel } from './app/pose-panel';
import { buildSkeleton, computePose, levelPitch, measureGroundOffset, resize, type JointAngles, type Proportions } from './core/skeleton';
import { createSkeletonVisual } from './render/skeleton-visual';
import { TIGER } from './shared/tiger';

/** first view: from the side, a little ahead */
const CAMERA = new Vector3(4.2, 1.5, 1.6);
const TARGET = new Vector3(0, 0.65, 0.25);
const LATERAL = new Vector3(1, 0, 0);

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
  stage.scene.add(forest.root, meadow.root);
  stage.camera.position.copy(CAMERA);
  stage.controls.target.copy(TARGET);
  stage.start(groundAt(0, 0));

  let visual: ReturnType<typeof createSkeletonVisual> | null = null;
  let shown = '';
  let segments = buildSkeleton(TIGER);
  const show = (angles: JointAngles, proportions: Proportions): void => {
    // only new proportions need new shapes
    if (shown !== JSON.stringify(proportions)) {
      shown = JSON.stringify(proportions);
      segments = buildSkeleton(resize(TIGER, proportions));
      visual?.dispose();
      visual = createSkeletonVisual(segments);
      stage.scene.add(visual.root);
    }
    // the paws stand on the ground as the rest pose would; bent legs lower the body until the lowest paw touches
    const heading = new Quaternion().setFromAxisAngle(LATERAL, levelPitch(segments, angles));
    const poses = computePose(segments, angles, new Vector3(0, groundAt(0, 0) + TIGER.rootHeight, -0.5), heading);
    const lift = measureGroundOffset(segments, poses, groundAt);
    for (const pose of poses) {
      pose.start.y += lift;
      pose.end.y += lift;
    }
    visual!.update(poses);
  };
  show({}, { size: 1, legs: 1, trunk: 1 });

  const hud = document.querySelector<HTMLElement>('#hud')!;
  const panel = createPosePanel(document.body, TIGER, show);
  createToolbar(
    hud,
    () => {
      setDocumentTexts();
      panel.relabel();
    },
    panel.toggle,
  );

  void stage.renderer.setAnimationLoop(() => {
    forest.update(0, 0);
    meadow.update(0, 0);
    terrain.update(0, 0);
    stage.follow(stage.controls.target);
    terrain.render(stage.renderer, stage.camera);
    stage.render();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
