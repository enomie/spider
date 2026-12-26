import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createAim } from './app/aim';
import { createCreaturePanel } from './app/creature-panel';
import { createCreaturePicker } from './app/creature-picker';
import { language, t } from './app/i18n';
import { createKeyboard } from './app/keyboard';
import { createCreature, PRESETS, type Creature, type CreatureDefinition } from './core';
import { createAimMarker } from './render/aim-marker';
import { createCreatureVisual, type CreatureVisual } from './render/creature-visual';
import { GRAVITY } from './shared/constants';
import { createStage } from './render/stage';
import { createObstacleCourse } from './world/obstacle-course';
import { createTestFloor } from './world/test-floor';

async function boot(): Promise<void> {
  document.documentElement.lang = language;
  document.title = t('app.title');

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!);
  stage.scene.add(createTestFloor(RAPIER, world));
  stage.scene.add(createObstacleCourse(RAPIER, world));
  world.step(); // makes the colliders visible to ray casts

  let creature: Creature;
  let visual: CreatureVisual | null = null;
  /** replaces the creature; with `keepPlace` the new one appears where the old one is */
  const show = (definition: CreatureDefinition, keepPlace = false): void => {
    let place = {};
    if (keepPlace) {
      const { bodyNodes, orientation } = creature.pose;
      const ahead = new Vector3(0, 0, 1).applyQuaternion(orientation);
      const position = bodyNodes[0]!.clone();
      position.y -= creature.definition.stanceHeight;
      place = { position, heading: Math.atan2(ahead.x, ahead.z) };
    }
    visual?.dispose();
    creature = createCreature({ rapier: RAPIER, world, definition, ...place });
    visual = createCreatureVisual(creature);
    stage.scene.add(visual.root);
  };
  const hud = document.querySelector<HTMLElement>('#hud')!;
  const panelHost = document.createElement('div');
  const panel = createCreaturePanel(panelHost, (definition) => show(definition, true));
  createCreaturePicker(hud, (definition) => {
    panel.load(definition);
    show(definition);
  });
  hud.append(panelHost);
  panel.load(PRESETS[0]!);
  show(PRESETS[0]!);

  const hint = document.createElement('div');
  hint.textContent = t('controls.hint');
  document.querySelector('#hud')!.append(hint);

  const aim = createAim(RAPIER, world, stage.renderer.domElement);
  const marker = createAimMarker();
  stage.scene.add(marker.mesh);
  let isSpaceHeld = false;
  const keyboard = createKeyboard(
    {
      Space: () => (isSpaceHeld = true),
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
  );
  let last = performance.now();
  void stage.renderer.setAnimationLoop((now: number) => {
    if (isSpaceHeld) creature.charge(aim.read(stage.camera)?.point);
    creature.update(Math.max(0, now - last) / 1000, keyboard.read(stage.camera));
    last = now;
    visual!.update();
    const target = creature.mode === 'attached' ? aim.read(stage.camera) : null;
    marker.update(target, target !== null && creature.canJump(target.point, target.normal));
    stage.follow(creature.pose.bodyNodes[0]!);
    stage.renderer.render(stage.scene, stage.camera);
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
