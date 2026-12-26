import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { createCreaturePicker } from './app/creature-picker';
import { language, t } from './app/i18n';
import { createCreature, PRESETS, type CreatureDefinition } from './core';
import { createCreatureVisual, type CreatureVisual } from './render/creature-visual';
import { createStage } from './render/stage';
import { createTestFloor } from './world/test-floor';

async function boot(): Promise<void> {
  document.documentElement.lang = language;
  document.title = t('app.title');

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!);
  stage.scene.add(createTestFloor(RAPIER, world));
  world.step(); // makes the colliders visible to ray casts

  let visual: CreatureVisual | null = null;
  const show = (definition: CreatureDefinition): void => {
    visual?.dispose();
    visual = createCreatureVisual(createCreature({ rapier: RAPIER, world, definition }));
    stage.scene.add(visual.root);
  };
  createCreaturePicker(document.querySelector<HTMLElement>('#hud')!, show);
  show(PRESETS[0]!);

  void stage.renderer.setAnimationLoop(() => stage.renderer.render(stage.scene, stage.camera));
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
