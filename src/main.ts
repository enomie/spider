import './measure/vendor/display.css';
import './style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import type { Actor, ActorContext, Place } from './app/actor';
import { createGameCamera } from './app/game-camera';
import { createAim } from './app/aim';
import { createBenchmarkScene, type SceneOptions } from './app/benchmark-scene';
import { createAnimalActor } from './app/animal-actor';
import { isAnimalName } from './app/animals';
import { blockBrowserControls } from './app/browser-controls';
import { createCreatureActor } from './app/creature-actor';
import { createCreaturePanel } from './app/creature-panel';
import { createCreaturePicker } from './app/creature-picker';
import { language, t } from './app/i18n';
import { createKeyboard } from './app/keyboard';
import { createPartPicker } from './app/part-picker';
import { armInput } from './app/armed-input';
import { createFireControl } from './app/fire-control';
import { HOLDABLES } from './app/holdables';
import { createWeaponPicker, type Weapon } from './app/weapon-picker';
import { createPauseMenu } from './app/pause-menu';
import { createPosePanel } from './app/pose-panel';
import { CLICK_SLOP, createShooting } from './app/shooting';
import { createSidePanel, type PanelContent } from './app/side-panel';
import { createToolbar } from './app/toolbar';
import { PRESETS, type CreatureDefinition } from './core';
import { meter } from './measure/vendor/meter';
import { createMeasuring, isMeasuringWanted } from './measure/vendor/three-webgpu';
import { budgets } from './shared/budgets';
import { createSurface } from './core/surface';
import { createAimMarker } from './render/aim-marker';
import { createStage } from './render/stage';
import { GRAVITY } from './shared/constants';
import { createBreakableTrees } from './world/breakable-trees';
import { createForest } from './world/forest';
import { createMeadow } from './world/meadow';
import { BLOCKS, createObstacleCourse } from './world/obstacle-course';
import { createTerrain, useTerrain } from './world/terrain';
import { PERCH, TEST_BLOCKS } from './world/course';
import { refreshColliders } from './world/refresh-colliders';

function setDocumentTexts(): void {
  document.documentElement.lang = language;
  document.title = t('app.title');
}

async function boot(): Promise<void> {
  setDocumentTexts();
  meter.isOn = isMeasuringWanted();

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!);
  const groundAt = useTerrain();
  const terrain = createTerrain(RAPIER, world, stage.scene);
  const course = createObstacleCourse(RAPIER, world, groundAt, [...BLOCKS, ...TEST_BLOCKS]);
  stage.scene.add(course);
  const trees = createBreakableTrees(RAPIER, world, groundAt);
  stage.scene.add(trees.root);
  const forest = createForest(RAPIER, world, groundAt, stage.renderer, undefined, trees);
  stage.scene.add(forest.root);
  const meadow = createMeadow(groundAt);
  stage.scene.add(meadow.root);
  stage.start(groundAt(0, 0));
  refreshColliders(world); // makes the colliders visible to ray casts

  const context: ActorContext = { rapier: RAPIER, world, scene: stage.scene, groundAt };
  const hud = document.querySelector<HTMLElement>('#hud')!;
  const panel = createSidePanel(document.body);
  let actor: Actor | undefined;
  let content: () => Pick<PanelContent, 'groups' | 'onReset'>;
  let isDebug = false;
  let isFurry = true;
  let shooting: ReturnType<typeof createShooting> | null = null;
  let view: Vector3 | undefined;
  /** where the one before the gecko stood: the next one goes on from there, not from the platform */
  let beforeGecko: Place | undefined;
  let shownId = '';

  const toggleDebug = (): void => {
    isDebug = !isDebug;
    actor?.setDebug(isDebug);
  };
  const toggleFur = (): void => {
    isFurry = !isFurry;
    actor?.setFur?.(isFurry);
  };
  const renderPanel = (): void =>
    panel.render({ ...content(), onDebug: actor?.hasDebug ? toggleDebug : undefined, onFur: actor?.setFur ? toggleFur : undefined });

  /** takes the old one off the stage and puts the one `create` makes where it stood */
  const replace = (create: (place: Place) => Actor, spot?: Place): void => {
    let place = spot;
    if (!place && actor) {
      place = actor.place();
      // one that was on a wall or in the air starts below
      const { x, y, z } = place.position;
      place.position.y = createSurface(RAPIER, world).groundBelow(place.position, 0.5, y - groundAt(x, z) + 3) ?? groundAt(x, z);
    }
    actor?.dispose();
    shooting?.clear();
    actor = create(place ?? { position: new Vector3(0, groundAt(0, 0), 0), heading: 0 });
    actor.setDebug(isDebug);
    actor.setFur?.(isFurry);
  };
  /** the camera moves only for one that is looked at differently, so the chosen angle stays */
  const look = (): void => {
    if (view?.equals(actor!.view)) return;
    view = actor!.view;
    const { point } = actor!.focus(stage.camera);
    stage.controls.target.copy(point);
    stage.camera.position.copy(point).add(view);
  };

  let dress: (() => void) | undefined;
  const pick = (id: string): void => {
    parts.show(id === 'humanoid');
    dress = undefined;
    const back = shownId === 'gecko' ? beforeGecko : undefined;
    if (id === 'gecko') beforeGecko = actor?.place();
    shownId = id;
    if (isAnimalName(id)) {
      // the gecko starts on a platform, clear of the grass
      const spot = id === 'gecko' ? { position: new Vector3(PERCH.x + course.position.x, PERCH.y + groundAt(PERCH.x, PERCH.z), PERCH.z + course.position.z), heading: 0 } : back;
      let animal: ReturnType<typeof createAnimalActor>;
      replace((place) => (animal = createAnimalActor(context, id, place)), spot);
      dress = () => animal.dress();
      const posing = createPosePanel(id, (settings) => animal.configure(settings), renderPanel);
      content = () => posing.content();
    } else {
      const preset = PRESETS.find((p) => p.id === id)!;
      replace((place) => createCreatureActor(context, preset, place), back);
      const rebuild = (definition: CreatureDefinition) => replace((place) => createCreatureActor(context, definition, place), actor!.place());
      const editor = createCreaturePanel(preset, rebuild, renderPanel);
      content = () => editor.content();
    }
    renderPanel();
    look();
  };

  const picker = createCreaturePicker(hud, pick);
  // after the creature picker, as they stand on the page
  const parts = createPartPicker(hud, () => dress?.());
  let weapon: Weapon = 'none';
  /** trigger and magazine of each weapon, kept while another is in hand */
  const guns = new Map(Object.entries(HOLDABLES).map(([name, holdable]) => [name, createFireControl(holdable)]));
  /** the left button is held, and was pressed since the last tick */
  const trigger = { isHeld: false, isPressed: false };
  const weapons = createWeaponPicker(parts.bar, (next) => {
    weapon = next;
    // armed, the right button aims and does not pan the view
    stage.controls.enablePan = next === 'none';
  });
  pick(PRESETS[0]!.id);
  view = actor!.view;

  const aim = createAim(RAPIER, world, stage.renderer.domElement);
  const marker = createAimMarker();
  stage.scene.add(marker.mesh);
  let isSpaceHeld = false;
  const aimAt = new Vector3();
  /** the right button is held: the weapon comes up to the eye */
  let isAiming = false;
  stage.renderer.domElement.addEventListener('pointerdown', (event) => event.button === 2 && (isAiming = true));
  // seen from outside a press may be a drag of the view: there only a click shoots
  const pressedAt = { x: 0, y: 0 };
  stage.renderer.domElement.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    Object.assign(pressedAt, { x: event.clientX, y: event.clientY });
    if (isPlaying()) trigger.isHeld = trigger.isPressed = true;
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button !== 0) return;
    const isClick = Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) <= CLICK_SLOP;
    if (!isPlaying() && isClick && event.target === stage.renderer.domElement) trigger.isPressed = true;
    trigger.isHeld = false;
  });
  window.addEventListener('blur', () => (trigger.isHeld = false));
  window.addEventListener('pointerup', (event) => event.button === 2 && (isAiming = false));
  window.addEventListener('blur', () => (isAiming = false));
  terrain.onShift((dx, dz) => {
    actor!.shift(dx, dz);
    stage.move(dx, dz);
    // the terrain moves their colliders
    for (const object of [course, trees.root]) {
      object.position.x -= dx;
      object.position.z -= dz;
    }
  });

  shooting = createShooting(RAPIER, world, stage.renderer.domElement, stage.camera, () => actor!, trees, forest, () => menu.isOpen() || weapon !== 'none');
  stage.scene.add(shooting.root);
  terrain.onShift((dx, dz) => shooting!.shift(dx, dz));
  const menu = createPauseMenu(document.body, 'game', (isOpen) => {
    if (isOpen) {
      keyboard.reset();
      gameCamera.unlock();
    }
  });
  createToolbar(
    hud,
    () => {
      setDocumentTexts();
      picker.relabel();
      parts.relabel();
      weapons.relabel();
      renderPanel();
      menu.relabel();
    },
    menu.toggle,
  );

  blockBrowserControls(() => !menu.isOpen());
  const gameCamera = createGameCamera(RAPIER, world, stage.renderer.domElement, stage.camera);
  /** playing, the aim is at the middle of the view */
  const isPlaying = () => gameCamera.mode !== 'view';
  const keyboard = createKeyboard(
    {
      Space: () => (isSpaceHeld = actor!.isUp),
      KeyR: () => actor!.toggleLimp(),
      KeyB: () => actor!.layOnBack?.(),
      KeyC: () => actor!.toggleDuck?.(),
      KeyV: () => {
        // back to looking on, the camera goes to where it belongs to this one
        if (gameCamera.cycle() === 'view') {
          view = undefined;
          look();
          stage.controls.enabled = true;
        } else stage.controls.enabled = false;
      },
      KeyG: toggleDebug,
      KeyE: weapons.cycle,
      KeyT: () => guns.get(weapon)?.reload(),
      KeyF: () => shooting!.toggle(),
      KeyH: () => shooting!.heal(),
      KeyX: () => {
        isSpaceHeld = false;
        // on the ground X goes upright and back, elsewhere it lets go
        if (!actor!.toggleUpright?.()) actor!.letGo();
      },
    },
    {
      Space: () => {
        if (!isSpaceHeld) return;
        isSpaceHeld = false;
        actor!.release(aim.read(stage.camera, isPlaying()));
      },
    },
    () => {
      isSpaceHeld = false;
      actor!.cancelCharge();
    },
    menu.isOpen,
  );

  const bench = createBenchmarkScene({
    camera: stage.camera, controls: stage.controls,
    actor: () => ({ id: shownId, view: actor!.view }),
    isPaused: () => menu.isOpen(),
  });
  const measuring = meter.isOn
    ? createMeasuring<SceneOptions>({ renderer: stage.renderer, budgets, isBuilt: () => forest.isBuilt(), setUpScene: (options) => bench.setUp(options) })
    : null;
  if (measuring) Object.assign(window, { debug: { benchmark: measuring.benchmark, meter } });

  let last = performance.now();
  void stage.renderer.setAnimationLoop((now: number) => {
    const dt = Math.max(0, now - last) / 1000;
    last = now;
    const whole = meter.start();
    measuring?.begin();
    meter.add('frame', dt * 1000);
    const current = actor!;
    const { x, z } = current.center;
    let at = meter.start();
    forest.update(x, z);
    meadow.update(x, z);
    // steps the world too: ray casts see new colliders only after that
    terrain.update(x, z);
    meter.stop('view.world', at);
    // paused: the world stands still, but is still drawn
    if (!menu.isOpen()) {
      // once flying, the key only climbs: held on through a landing it must not charge again
      if (current.isFlying) isSpaceHeld = false;
      const tick = meter.start();
      // playing, the head follows the view, not the spot in its middle; a jump is still aimed there
      const pointer = isPlaying() && !isSpaceHeld ? null : aim.read(stage.camera, isPlaying());
      let input = bench.input() ?? { ...keyboard.read(stage.camera), isFacingView: isPlaying() };
      let held: Parameters<NonNullable<typeof current.hold>>[0] = null;
      if (weapon !== 'none' && current.hold) {
        // at what the view is on; at open sky, far along it
        const point = aim.read(stage.camera, isPlaying())?.point ?? stage.camera.getWorldDirection(aimAt).multiplyScalar(50).add(stage.camera.position);
        const armed = armInput(input, current.center, point, isAiming, isPlaying());
        input = armed.input;
        const gun = guns.get(weapon)!;
        held = { weapon, target: armed.target, shots: gun.shots, isReloading: gun.isReloading };
      }
      current.update(dt, input, pointer, stage.camera, isSpaceHeld);
      current.hold?.(held, isAiming);
      const barrel = weapon === 'none' ? null : current.barrel;
      if (barrel) {
        const gun = guns.get(weapon)!;
        // running, the weapon is lowered and not fired
        if (gun.update(dt, { ...trigger, isHeld: trigger.isHeld && !input.isSprinting, reloads: barrel.reloads })) shooting!.fireSighted(barrel.muzzle, barrel.sight, barrel.way);
      }
      trigger.isPressed = false;
      weapons.showAmmo(weapon === 'none' ? null : guns.get(weapon)!.rounds);
      meter.stop('tick.actor', tick);
      at = meter.start();
      shooting!.update(dt);
      meter.stop('tick.shooting', at);
      meter.stop('tick', tick);
    }
    at = meter.start();
    current.draw(stage.camera);
    const target = !menu.isOpen() && !shooting!.isActive() ? current.aim(aim.read(stage.camera, isPlaying())) : null;
    marker.update(target?.at ?? null, target?.isReachable ?? false);
    // the ring as large as suits who is to jump there
    marker.mesh.scale.setScalar(current.markerScale);
    const { point, floor } = current.focus(stage.camera);
    stage.follow(point, floor);
    gameCamera.update({ center: current.center, eye: (out, way) => current.eye(out, way), reach: current.view.length(), sights: current.sights }, dt);
    meter.stop('view.actor', at);
    at = meter.start();
    meter.pass('terrain', () => terrain.render(stage.renderer, stage.camera));
    meter.pass('world', () => stage.render());
    meter.stop('render', at);
    meter.stop('cpu', whole);
    measuring?.end(dt);
    const display = measuring?.display() ?? null;
    if (display && !display.isConnected) document.body.append(display);
    if (!display) document.querySelector('.meter')?.remove();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
