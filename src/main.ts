import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { createCreaturePicker } from './app/creature-picker';
import { language, t } from './app/i18n';
import { createKeyboard } from './app/keyboard';
import { createCreature, PRESETS, type Creature, type CreatureDefinition } from './core';
import { createCreatureVisual, type CreatureVisual } from './render/creature-visual';
import { createStage } from './render/stage';
import { createObstacleCourse } from './world/obstacle-course';
import { createTestFloor } from './world/test-floor';

async function boot(): Promise<void> {
  document.documentElement.lang = language;
  document.title = t('app.title');

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!);
  stage.scene.add(createTestFloor(RAPIER, world));
  stage.scene.add(createObstacleCourse(RAPIER, world));
  world.step(); // makes the colliders visible to ray casts

  let creature: Creature;
  let visual: CreatureVisual | null = null;
  const show = (definition: CreatureDefinition): void => {
    visual?.dispose();
    creature = createCreature({ rapier: RAPIER, world, definition });
    visual = createCreatureVisual(creature);
    stage.scene.add(visual.root);
  };
  createCreaturePicker(document.querySelector<HTMLElement>('#hud')!, show);
  show(PRESETS[0]!);

  const hint = document.createElement('div');
  hint.textContent = t('controls.hint');
  document.querySelector('#hud')!.append(hint);

  const keyboard = createKeyboard();
  let last = performance.now();
  void stage.renderer.setAnimationLoop((now: number) => {
    creature.update(Math.max(0, now - last) / 1000, keyboard.read(stage.camera));
    last = now;
    visual!.update();
    stage.follow(creature.pose.bodyNodes[0]!);
    stage.renderer.render(stage.scene, stage.camera);
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
