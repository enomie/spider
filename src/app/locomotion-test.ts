/** Entry of `locomotion-test.html`: the test course, with quick switching between stations and creatures. */
import '../measure/vendor/display.css';
import '../style.css';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { PRESETS } from '../core';
import { createAimMarker } from '../render/aim-marker';
import { createMeterGrid } from '../render/meter-grid';
import { createStage } from '../render/stage';
import { GRAVITY } from '../shared/constants';
import { getSunDirection } from '../sky/sun-direction';
import { createObstacleCourse } from '../world/obstacle-course';
import { refreshColliders } from '../world/refresh-colliders';
import { COURSE_FLOOR, STATIONS } from '../world/test-course';
import type { Actor, ActorContext, Place } from './actor';
import { createAim } from './aim';
import { createAnimalActor, defaultPose } from './animal-actor';
import { COMPARED_SIZES } from './compared-sizes';
import { isAnimalName } from './animals';
import { createAutopilot } from './autopilot';
import { blockBrowserControls } from './browser-controls';
import { createCreatureActor } from './creature-actor';
import { createCreaturePicker, PICKER_GROUPS } from './creature-picker';
import { language, t } from './i18n';
import { createKeyboard } from './keyboard';
import { createPauseMenu } from './pause-menu';
import { createToolbar } from './toolbar';

/** high and from behind to one side, so what one looks at is lit and shadows stay short */
const SUN = getSunDirection(50, 145);
const SLOW_FACTOR = 0.25;

async function boot(): Promise<void> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  const stage = await createStage(document.querySelector<HTMLElement>('#app')!, SUN);
  const solids = STATIONS.flatMap(({ blocks }) => blocks);
  const floor = createObstacleCourse(RAPIER, world, undefined, [COURSE_FLOOR], { solid: createMeterGrid(0x9aa0a6), roof: createMeterGrid(0x9aa0a6) });
  const roof = createMeterGrid(0x8fb4d9);
  roof.transparent = true;
  roof.opacity = 0.35;
  roof.depthWrite = false;
  stage.scene.add(floor, createObstacleCourse(RAPIER, world, undefined, solids, { solid: createMeterGrid(0xc9a36b), roof }));
  refreshColliders(world);

  const context: ActorContext = { rapier: RAPIER, world, scene: stage.scene, groundAt: () => 0 };
  const hud = document.querySelector<HTMLElement>('#hud')!;

  const ids: string[] = PICKER_GROUPS.flatMap(({ entries }) => entries.map(({ id }) => id));
  const query = new URLSearchParams(location.search);
  let station = STATIONS[Number(query.get('station') ?? 1) - 1] ?? STATIONS[0]!;
  let creatureId = ids.find((id) => id === query.get('creature')) ?? 'humanoid';
  let isAuto = query.get('auto') !== '0';
  let isPaused = false;
  let isSlow = false;
  /** the autopilot runs instead of walking */
  let isRunningLaps = query.get('run') === '1';
  let isDebug = false;
  let isSpaceHeld = false;
  /** kept from run to run */
  let isDucked = false;
  /** only the human prefers to go upright */
  let isUpright = creatureId === 'humanoid';
  let actor: Actor | undefined;
  let autopilot = createAutopilot(station.end);

  /** the address says what is shown, so it can be passed on */
  const remember = (): void => {
    const next = new URLSearchParams({ station: String(STATIONS.indexOf(station) + 1), creature: creatureId });
    if (!isAuto) next.set('auto', '0');
    if (isRunningLaps) next.set('run', '1');
    history.replaceState(null, '', `?${next}`);
  };

  /** a fresh one at the start of the station; `isNewView` also puts the camera back */
  const restart = (isNewView = false): void => {
    actor?.dispose();
    isSpaceHeld = false;
    const place: Place = { position: new Vector3(station.x, 0, 0), heading: 0 };
    const preset = PRESETS.find((p) => p.id === creatureId);
    if (isAnimalName(creatureId)) {
      const animal = createAnimalActor(context, creatureId, place);
      const pose = defaultPose(creatureId);
      animal.configure({ ...pose, proportions: { ...pose.proportions, size: COMPARED_SIZES[creatureId] } });
      actor = animal;
    } else actor = createCreatureActor(context, preset!, place);
    actor.setDebug(isDebug);
    if (isDucked) actor.toggleDuck?.();
    actor.setUpright?.(isUpright);
    autopilot.reset();
    if (!isNewView) return;
    const { point } = actor.focus(stage.camera);
    stage.controls.target.copy(point);
    // the small one is shown large here: looked at from as far as the others
    const view = creatureId === 'gecko' ? actor.view.clone().multiplyScalar(COMPARED_SIZES.gecko) : actor.view;
    stage.camera.position.copy(point).add(view);
  };

  const panel = document.createElement('div');
  panel.className = 'part-picker';
  const stationSelect = document.createElement('select');
  stationSelect.append(...STATIONS.map((_, i) => new Option('', String(i))));
  const toggle = (onClick: () => void): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      button.blur();
      onClick();
    });
    return button;
  };

  const showState = (): void => {
    stationSelect.value = String(STATIONS.indexOf(station));
    autoButton.setAttribute('aria-pressed', String(isAuto));
    pauseButton.setAttribute('aria-pressed', String(isPaused));
    slowButton.setAttribute('aria-pressed', String(isSlow));
    runButton.setAttribute('aria-pressed', String(isRunningLaps));
    duckButton.setAttribute('aria-pressed', String(isDucked));
    uprightButton.disabled = !actor?.canGoUpright;
    uprightButton.setAttribute('aria-pressed', String(isUpright && !uprightButton.disabled));
  };
  const goTo = (index: number): void => {
    const next = STATIONS[index];
    if (!next) return;
    station = next;
    autopilot = createAutopilot(station.end);
    restart(true);
    showState();
    remember();
  };
  const setAuto = (isOn: boolean): void => {
    if (isAuto === isOn) return;
    isAuto = isOn;
    autopilot.reset();
    showState();
    remember();
  };
  const togglePause = (): void => {
    isPaused = !isPaused;
    showState();
  };
  const toggleSlow = (): void => {
    isSlow = !isSlow;
    showState();
  };
  /** the next run of the station, walked or run */
  const toggleRun = (): void => {
    isRunningLaps = !isRunningLaps;
    isAuto = true;
    restart();
    showState();
    remember();
  };
  const toggleDuck = (): void => {
    isDucked = !isDucked;
    actor!.toggleDuck?.();
    showState();
  };
  const toggleUpright = (): void => {
    isUpright = !isUpright;
    // walking it would come down again at once
    setAuto(false);
    actor!.setUpright?.(isUpright);
    showState();
  };
  /** the jump key, also while the autopilot steers: it gathers while held and jumps when let go */
  const holdJump = (): void => {
    isSpaceHeld = actor!.isUp;
  };
  const letJump = (): void => {
    if (!isSpaceHeld) return;
    isSpaceHeld = false;
    // the autopilot does not aim: it jumps the way it goes
    actor!.release(isAuto ? null : aim.read(stage.camera));
  };
  stationSelect.addEventListener('change', () => {
    goTo(Number(stationSelect.value));
    stationSelect.blur();
  });
  const autoButton = toggle(() => setAuto(!isAuto));
  const resetButton = toggle(() => restart());
  const pauseButton = toggle(togglePause);
  const slowButton = toggle(toggleSlow);
  const runButton = toggle(toggleRun);
  const duckButton = toggle(toggleDuck);
  const uprightButton = toggle(toggleUpright);
  const jumpButton = toggle(() => {});
  jumpButton.addEventListener('pointerdown', (event) => {
    jumpButton.setPointerCapture(event.pointerId);
    holdJump();
  });
  for (const type of ['pointerup', 'pointercancel']) jumpButton.addEventListener(type, letJump);
  const states = document.createElement('div');
  states.className = 'segmented';
  states.append(autoButton, runButton, duckButton, uprightButton, jumpButton, resetButton, pauseButton, slowButton);
  panel.append(stationSelect, states);

  const picker = createCreaturePicker(hud, (id) => {
    creatureId = id;
    isUpright = id === 'humanoid';
    restart(true);
    showState();
    remember();
  });
  picker.select(creatureId);
  hud.append(panel);

  const relabel = (): void => {
    document.documentElement.lang = language;
    document.title = t('course.title');
    picker.relabel();
    stationSelect.setAttribute('aria-label', t('course.station'));
    STATIONS.forEach(({ id }, i) => (stationSelect.options[i]!.text = `${i + 1} · ${t(`station.${id}`)}`));
    autoButton.textContent = t('course.autopilot');
    resetButton.textContent = t('course.reset');
    pauseButton.textContent = t('course.pause');
    slowButton.textContent = t('course.slow');
    runButton.textContent = t('course.run');
    duckButton.textContent = t('course.duck');
    jumpButton.textContent = t('course.jump');
    uprightButton.textContent = t('course.upright');
    menu.relabel();
  };

  const aim = createAim(RAPIER, world, stage.renderer.domElement);
  const marker = createAimMarker();
  stage.scene.add(marker.mesh);
  const menu = createPauseMenu(document.body, 'locomotion', (isOpen) => {
    if (isOpen) keyboard.reset();
  });
  createToolbar(hud, relabel, menu.toggle);
  blockBrowserControls(() => !menu.isOpen());
  const keyboard = createKeyboard(
    {
      ...Object.fromEntries(STATIONS.map((_, i) => [`Digit${i + 1}`, () => goTo(i)])),
      KeyT: () => restart(),
      KeyG: () => setAuto(!isAuto),
      KeyP: togglePause,
      KeyL: toggleSlow,
      KeyF: toggleRun,
      Space: holdJump,
      KeyR: () => actor!.toggleLimp(),
      KeyB: () => actor!.layOnBack?.(),
      KeyC: toggleDuck,
      KeyV: () => actor!.setDebug((isDebug = !isDebug)),
      KeyX: () => {
        isSpaceHeld = false;
        // on the ground X goes upright and back, elsewhere it lets go
        if (!actor!.toggleUpright?.()) return actor!.letGo();
        isUpright = !isUpright;
        // walking it would come down again at once
        setAuto(false);
        showState();
      },
    },
    {
      Space: letJump,
    },
    () => {
      isSpaceHeld = false;
      actor?.cancelCharge();
    },
    menu.isOpen,
  );

  restart(true);
  showState();
  relabel();

  let last = performance.now();
  void stage.renderer.setAnimationLoop((now: number) => {
    const dt = (Math.max(0, now - last) / 1000) * (isSlow ? SLOW_FACTOR : 1);
    last = now;
    refreshColliders(world);
    const isRunning = !menu.isOpen() && !isPaused;
    if (isRunning) {
      const manual = keyboard.read(stage.camera);
      if (manual.x || manual.z || manual.y) setAuto(false);
      if (actor!.isFlying) isSpaceHeld = false;
      const auto = isAuto ? autopilot.update(dt, actor!.center, actor!.height, actor!.isUp) : null;
      if (auto?.isDone) restart();
      actor!.update(dt, auto ? { ...auto.input, isSprinting: isRunningLaps } : manual, aim.read(stage.camera), stage.camera, isSpaceHeld || !!auto?.isCharging);
      if (auto?.isReleasing) actor!.release(null);
    }
    const current = actor!;
    current.draw(stage.camera);
    const target = isRunning && !isAuto ? current.aim(aim.read(stage.camera)) : null;
    marker.update(target?.at ?? null, target?.isReachable ?? false);
    marker.mesh.scale.setScalar(current.markerScale);
    const { point, floor: lowest } = current.focus(stage.camera);
    stage.follow(point, lowest);
    stage.render();
  });
}

void boot().catch((error: unknown) => {
  console.error(error);
  document.querySelector('#hud')!.textContent = `${t('error.start')}: ${String(error)}`;
});
