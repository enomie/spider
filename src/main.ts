import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { blockBrowserControls } from './app/browser-controls';
import { createAim } from './app/aim';
import { createCreaturePanel } from './app/creature-panel';
import { createCreaturePicker } from './app/creature-picker';
import { language, t } from './app/i18n';
import { createPauseMenu } from './app/pause-menu';
import { createShooting } from './app/shooting';
import { createToolbar } from './app/toolbar';
import { createKeyboard } from './app/keyboard';
import { createCreature, PRESETS, type Creature, type CreatureDefinition } from './core';
import { createAimMarker } from './render/aim-marker';
import { createCreatureVisual, type CreatureVisual } from './render/creature/creature-visual';
import { GRAVITY } from './shared/constants';
import { createPerceptionView } from './render/perception-view';
import { createStage } from './render/stage';
import { SUN_DIRECTION } from './render/sun';
import { createObstacleCourse } from './world/obstacle-course';
import { createForest } from './world/forest';
import { createMeadow } from './world/meadow';
import { createTerrain, useTerrain } from './world/terrain';
import { createBreakableTrees } from './world/breakable-trees';

/** lowest the camera gets above the ground while flying */
const CAMERA_HEIGHT = 0.2;

function setDocumentTexts(): void {
  document.documentElement.lang = language;
  document.title = t('app.title');
}

async function boot(): Promise<void> {
  setDocumentTexts();

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!);
  const groundAt = useTerrain();
  const terrain = createTerrain(RAPIER, world, stage.scene);
  const course = createObstacleCourse(RAPIER, world, groundAt);
  stage.scene.add(course);
  const trees = createBreakableTrees(RAPIER, world, groundAt);
  stage.scene.add(trees.root);
  const forest = createForest(RAPIER, world, groundAt, stage.renderer, undefined, trees);
  stage.scene.add(forest.root);
  const meadow = createMeadow(groundAt);
  stage.scene.add(meadow.root);
  stage.start(groundAt(0, 0));
  world.step(); // makes the colliders visible to ray casts

  let creature: Creature;
  let visual: CreatureVisual | null = null;
  let isDebug = false;
  let shooting: ReturnType<typeof createShooting> | null = null;
  /** replaces the creature; with `keepPlace` the new one appears where the old one is */
  const show = (definition: CreatureDefinition, keepPlace = false): void => {
    let place: { position: Vector3; heading?: number } = { position: new Vector3(0, groundAt(0, 0), 0) };
    if (keepPlace) {
      const { bodyNodes, orientation } = creature.pose;
      const ahead = new Vector3(0, 0, 1).applyQuaternion(orientation);
      const position = bodyNodes[0]!.clone();
      position.y -= creature.definition.stanceHeight;
      place = { position, heading: Math.atan2(ahead.x, ahead.z) };
    }
    shooting?.clear();
    visual?.dispose();
    creature = createCreature({ rapier: RAPIER, world, definition, ...place });
    visual = createCreatureVisual(creature, SUN_DIRECTION);
    creature.setDebug(isDebug);
    stage.scene.add(visual.root);
  };
  const hud = document.querySelector<HTMLElement>('#hud')!;
  const panelHost = document.createElement('div');
  const panel = createCreaturePanel(panelHost, (definition) => show(definition, true));
  const picker = createCreaturePicker(hud, (definition) => {
    panel.load(definition);
    show(definition);
  });
  panel.load(PRESETS[0]!);
  show(PRESETS[0]!);

  const aim = createAim(RAPIER, world, stage.renderer.domElement);
  const marker = createAimMarker();
  stage.scene.add(marker.mesh);
  let isSpaceHeld = false;
  const senses = createPerceptionView();
  stage.scene.add(senses.root);
  terrain.onShift((dx, dz) => {
    creature.shift(dx, dz);
    stage.move(dx, dz);
    course.position.x -= dx;
    course.position.z -= dz;
    trees.root.position.x -= dx;
    trees.root.position.z -= dz;
  });

  shooting = createShooting(RAPIER, world, stage.renderer.domElement, stage.camera, () => ({ creature, visual: visual! }), trees, forest, () => menu.isOpen());
  stage.scene.add(shooting.root);
  terrain.onShift((dx, dz) => shooting!.shift(dx, dz));
  const menu = createPauseMenu(document.body, panelHost, (isOpen) => {
    if (isOpen) keyboard.reset();
  });
  createToolbar(
    hud,
    () => {
      setDocumentTexts();
      picker.relabel();
      panel.relabel();
      menu.relabel();
    },
    menu.toggle,
  );

  blockBrowserControls(() => !menu.isOpen());
  const keyboard = createKeyboard(
    {
      Space: () => (isSpaceHeld = true),
      KeyV: () => {
        isDebug = !isDebug;
        senses.root.visible = isDebug;
        creature.setDebug(isDebug);
      },
      KeyF: () => shooting!.toggle(),
      KeyH: () => shooting!.heal(),
      KeyX: () => {
        isSpaceHeld = false;
        creature.cancelCharge();
        creature.letGo();
      },
    },
    {
      Space: () => {
        if (!isSpaceHeld) return;
        isSpaceHeld = false;
        creature.release(aim.read(stage.camera));
      },
    },
    () => {
      isSpaceHeld = false;
      creature.cancelCharge();
    },
    menu.isOpen,
  );
  let last = performance.now();
  void stage.renderer.setAnimationLoop((now: number) => {
    const at = creature.pose.bodyNodes[0]!;
    forest.update(at.x, at.z);
    meadow.update(at.x, at.z);
    terrain.update(at.x, at.z);
    // paused: the world stands still, but is still drawn, so edits in the menu show
    if (!menu.isOpen()) {
      // once flying, the key only climbs: held on through a landing it must not charge again
      if (creature.mode === 'flying') isSpaceHeld = false;
      if (isSpaceHeld) creature.charge(aim.read(stage.camera)?.point);
      // at the pointer, without one at the viewer
      creature.look(aim.read(stage.camera)?.point ?? stage.camera.position);
      creature.update(Math.max(0, now - last) / 1000, keyboard.read(stage.camera));
      shooting!.update(Math.max(0, now - last) / 1000);
    }
    last = now;
    visual!.update(stage.camera.position);
    if (isDebug) senses.update(creature.perception);
    const target = !menu.isOpen() && !shooting!.isActive() && creature.mode === 'attached' ? aim.read(stage.camera) : null;
    marker.update(target, target !== null && creature.canJump(target.point, target.normal));
    const isFlying = creature.mode === 'flying';
    const floor = isFlying ? groundAt(stage.camera.position.x, stage.camera.position.z) + CAMERA_HEIGHT : undefined;
    stage.follow(creature.pose.bodyNodes[0]!, floor);
    terrain.render(stage.renderer, stage.camera);
    stage.render();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
