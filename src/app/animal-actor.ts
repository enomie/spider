/** A skeleton animal on the stage: its movement, drawing, ragdoll and getting up. */
import { createHoldableView } from '../render/holdable-view';
import { HOLDABLES, type HoldableName } from './holdables';
import { createLooseThing } from './loose-thing';
import { createSlots, freeSlot, weaponIn } from '../core/skeleton/slots';
import { createBeltView } from '../render/belt-view';
import { createBackpackView } from '../render/backpack-view';
import { BACKPACKS, type BackpackName } from '../shared/backpack';
import { loadBackpack } from './backpack-choice';
import { createPackCarry, packHandle } from '../core/skeleton/pack-carry';
import { holdableShapes } from '../shared/holdable-shape';
import { Vector3, Quaternion } from 'three';
import { NEUTRAL_GAIT_STYLE, type GaitStyle } from '../shared/skeleton/gait-style';
import { createSurface } from '../core/surface';
import { createGetUp } from '../core/get-up';
import { mirrorBodyNet } from '../core/skeleton/body-net';
import { toLimbBody } from '../core/skeleton/limb-body';
import { findStand } from '../core/skeleton/stand';
import { layOnBack } from '../core/skeleton/on-back';
import { computePose, type Proportions } from '../core/skeleton/skeleton';
import { createSkeletonRagdoll } from '../core/skeleton/skeleton-ragdoll';
import { createSkeletonVolume } from '../core/skeleton/skeleton-volume';
import { createFootstepView } from '../render/footstep-view';
import { createVolumeView } from '../render/volume-view';
import { createBodyVisual } from '../render/skeleton/body-visual';
import { createPhysicsView } from '../render/skeleton/physics-view';
import { createSkeletonVisual } from '../render/skeleton/skeleton-visual';
import { isMostlyOnWood } from '../world/losing-hold';
import type { Actor, ActorContext, Place } from './actor';
import { ANIMAL_KINDS } from './animal-kinds';
import { createWalker } from './animal-walkers';
import { ANIMAL_DEFINITIONS, RUN_SPEEDS, type AnimalName } from './animals';
import { loadFigureColors } from './figure-colors';
import { createLimpState, type LimpBody } from './limp-state';
import type { JointAngles, SegmentPose } from '../shared/skeleton/segment-types';

/** how far from wood a hand or foot still counts as holding it, meters, for a big one */
const HOLD_REACH = 0.15;
/** what it stands and holds on */
const FEET = /^(frontToes|hindToes)$/;

export interface PoseSettings {
  angles: JointAngles;
  proportions: Proportions;
  backMotion: number;
  runSpeed: number;
  /** only an upright walker reads it */
  gaitStyle: GaitStyle;
}

export const defaultPose = (name: AnimalName): PoseSettings => ({
  angles: {},
  proportions: { size: 1, legs: 1, trunk: 1 },
  backMotion: 1,
  runSpeed: RUN_SPEEDS[name],
  gaitStyle: NEUTRAL_GAIT_STYLE,
});

interface AnimalActor extends Actor {
  configure(next: PoseSettings): void;
  /** built anew where it stands, in the parts chosen by now */
  dress(): void;
}

export function createAnimalActor({ rapier, world, scene, groundAt }: ActorContext, name: AnimalName, start: Place): AnimalActor {
  let settings = defaultPose(name);
  const kind = ANIMAL_KINDS[name];
  const { scale } = kind;
  const physics = createPhysicsView(rapier, world);
  scene.add(physics.root);
  const volumeView = createVolumeView();
  const footstepView = createFootstepView();
  footstepView.root.visible = false;
  scene.add(footstepView.root);
  scene.add(volumeView.root);
  let isDebug = false;
  let isFurry = true;
  let viewpoint: Vector3 | undefined;

  /** the movement, the drawn segments and the drawing for the current proportions */
  const build = ({ position, heading }: Place) => {
    const { proportions } = settings;
    const { walker, segments, debug } = createWalker(name, { rapier, world, proportions, position, heading });
    walker.setBackMotion(settings.backMotion);
    walker.setGaitStyle?.(settings.gaitStyle);
    walker.setRunSpeed(settings.runSpeed);
    debug?.setDebug(isDebug);
    const visual = createSkeletonVisual(segments, kind.colors);
    scene.add(visual.root);
    const bind = computePose(segments, kind.bindAngles, new Vector3(0, kind.bindHeight(proportions.size * proportions.legs), 0));
    const net = kind.loadBody({ segments, poses: bind });
    const skin = createBodyVisual(mirrorBodyNet(net, segments), bind, loadFigureColors(), kind.coat && { coat: kind.coat, segments });
    skin.setFur(isFurry);
    scene.add(skin.root);
    const view = {
      update(poses: readonly SegmentPose[], claws: Parameters<typeof visual.update>[1]): void {
        // the debug view looks at the bones
        const isBare = isDebug && debug !== undefined;
        visual.showBones(isBare, kind.hasOwnEyes);
        visual.update(poses, claws);
        skin.root.visible = !isBare;
        skin.update(poses, viewpoint);
      },
      setFur: (isOn: boolean) => skin.setFur(isOn),
      dispose(): void {
        skin.dispose();
        visual.dispose();
      },
    };
    return { walker, debug, segments, visual: view, volume: createSkeletonVolume(segments) };
  };
  let body = build(start);
  let heading = start.heading;
  let poses: readonly SegmentPose[] = body.walker.pose(settings.angles);

  const limp = createLimpState();
  /** as it stands, to stand up to, and the way it faced then */
  let stance: readonly SegmentPose[] = poses;
  let stanceHeading = heading;
  /** the last two poses it walked in give the ragdoll its speed */
  let walked: { poses: SegmentPose[]; before: SegmentPose[]; dt: number } = { poses: [], before: [], dt: 0 };
  const dropRagdoll = (): void => {
    limp.drop();
    walked = { poses: [], before: [], dt: 0 };
  };

  const place = (): Place => {
    heading = body.walker.heading;
    return { position: body.walker.position.clone(), heading };
  };

  const rebuild = (at: Place): void => {
    dropRagdoll();
    body.visual.dispose();
    body = build(at);
    heading = at.heading;
    poses = body.walker.pose(settings.angles);
    stance = poses;
    stanceHeading = at.heading;
  };

  const createLimpBody = (): LimpBody | undefined => {
    if (!walked.poses.length) return undefined;
    body.walker.cancelCharge();
    body.debug?.setDebug(false);
    physics.root.visible = false;
    const ragdoll = createSkeletonRagdoll({ rapier, world, segments: body.segments, scale, ...walked });
    const limbBody = toLimbBody(body.segments, stance, body.walker.heading);
    const surface = createSurface(rapier, world, scale);
    const gettingUp = createGetUp({ body: limbBody, muscles: ragdoll, standing: stance, groundBelow: (point, depth) => surface.groundBelow(point, depth) });
    return {
      update(dt) {
        gettingUp.update(dt);
        ragdoll.update(dt);
        poses = ragdoll.pose();
      },
      get isStanding() {
        return gettingUp.isStanding;
      },
      shift(x, z) {
        ragdoll.shift(x, z);
        poses = ragdoll.pose();
      },
      dispose: () => ragdoll.dispose(),
      takeStanding() {
        const stood = ragdoll.pose();
        const stand = findStand(body.segments, stance, stanceHeading, stood);
        // the movement is built anew under it, and goes on from the pose it is in
        return () => {
          const ground = createSurface(rapier, world).groundBelow(stand.position, 0.5, 3) ?? groundAt(stand.position.x, stand.position.z);
          rebuild({ position: stand.position.setY(ground), heading: stand.heading });
          body.walker.takeOver(stood);
          poses = body.walker.pose(settings.angles);
        };
      },
    };
  };

  const focus = new Vector3();
  const weapons = name === 'humanoid' ? Object.entries(HOLDABLES).map(([id, holdable]) => ({ id, holdable, view: createHoldableView(holdable) })) : [];
  for (const { view } of weapons) scene.add(view.root);
  let inHand: HoldableName | null = null;
  // what is in the hands falls when it goes limp; the slots keep theirs
  const drops = new Map(
    weapons.map(({ id, holdable }) => [id, createLooseThing(rapier, world, holdableShapes(holdable), holdable.mass)]),
  );
  const slots = weapons.length > 0 ? createSlots(body.segments) : null;
  const belt = weapons.length > 0 ? createBeltView(body.segments, weapons.map(({ holdable }) => holdable)) : null;
  if (belt) scene.add(belt.root);
  // worn by whoever has hands to use it
  const dressPack = (chosen: BackpackName) => {
    const data = BACKPACKS[chosen];
    const view = createBackpackView(data);
    scene.add(view.root);
    return {
      data,
      view,
      carry: createPackCarry(body.segments, data),
      /** off the back and in no hand; its middle is the middle of its shell */
      loose: createLooseThing(rapier, world, [{ size: data.shell.size, at: [0, 0, 0] }], 14),
    };
  };
  let pack = weapons.length > 0 ? dressPack(loadBackpack()) : null;
  /** the pack is being picked up: the hand is on its way down */
  let isFetchingPack = false;
  let drawnAt = performance.now();
  const dropPack = (): void => {
    if (!pack?.carry.drop()) return;
    const { place } = pack.carry;
    pack.loose.release(new Vector3(...pack.data.shell.at).applyQuaternion(place.turn).add(place.position), place.turn);
  };
  const undressPack = (): void => {
    pack?.view.dispose();
    pack?.loose.take();
    isFetchingPack = false;
  };
  /** spare magazines of each weapon; full until the game says otherwise */
  let spares: readonly number[] = weapons.map(({ holdable }) => holdable.spares.count);
  /** dropped and not taken up again */
  const lost = new Set<string>();
  /** where on the body each one is kept: a back weapon in whichever back slot was free as it was taken up */
  const kept = new Map(weapons.map(({ id, holdable }) => [id, holdable.slot]));
  const holding = { id: '', position: new Vector3(), turn: new Quaternion() };
  const aimingEye = new Vector3();
  let isSighting = false;

  return {
    place,
    view: kind.view,
    markerScale: scale,
    hasDebug: true,
    isFlying: false,
    target: null,
    get center() {
      return body.walker.center as Vector3;
    },
    get height() {
      return ANIMAL_DEFINITIONS[name].rootHeight * settings.proportions.size;
    },
    get isUp() {
      return limp.isUp;
    },
    eye(out, way) {
      // at the front of the head, so the camera does not see it from inside
      const head = body.segments.findIndex((segment) => segment.id === 'skull');
      const { start, end } = poses[head]!;
      const flat = Math.hypot(way.x, way.z) || 1;
      const ahead = body.segments[head]!.definition.length / flat;
      out.addVectors(start, end).multiplyScalar(0.5);
      out.x += way.x * ahead;
      out.z += way.z * ahead;
      return out;
    },
    focus() {
      // the middle of the trunk, so the view does not jump as it goes limp
      if (limp.isLimp) return { point: focus.copy(poses[1]!.start) };
      return { point: focus.copy(body.walker.center) };
    },
    dress() {
      rebuild(place());
    },
    configure(next) {
      const isNewShape = JSON.stringify(next.proportions) !== JSON.stringify(settings.proportions);
      settings = next;
      body.walker.setBackMotion(next.backMotion);
      body.walker.setGaitStyle?.(next.gaitStyle);
      body.walker.setRunSpeed(next.runSpeed);
      // only new proportions need new shapes and a new walk
      if (isNewShape) rebuild(place());
    },
    update(dt, input, pointer, _camera, isCharging) {
      if (limp.update(dt)) return;
      const { walker } = body;
      if (isCharging) walker.charge();
      // at the pointer; without one it looks ahead
      walker.look(pointer?.point ?? null);
      walker.update(dt, input);
      poses = walker.pose(settings.angles);
      // copies: the movement may reuse its vectors
      if (dt > 0) walked = { before: walked.poses, dt, poses: poses.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() })) };
      if (walker.takeImpact()) limp.goLimp(createLimpBody);
    },
    ...(kind.coat && {
      setFur(isOn: boolean) {
        isFurry = isOn;
        body.visual.setFur(isOn);
      },
    }),
    ...(weapons.length > 0 && {
      hold(aim: { weapon: HoldableName; target: Vector3; shots: number; isReloading: boolean } | null, isAiming: boolean) {
        // the hand that holds the pack puts it back first
        if (aim) pack?.carry.stow();
        const wanted = aim && !lost.has(aim.weapon) && !['off', 'held', 'on'].includes(pack?.carry.phase ?? 'worn') ? aim : null;
        isSighting = isAiming && wanted !== null;
        inHand = wanted?.weapon ?? null;
        // also after the movement was built anew
        for (const { id, holdable } of weapons) body.walker.draw?.keep(holdable, kept.get(id)!);
        body.walker.hold?.(wanted && { ...wanted, holdable: HOLDABLES[wanted.weapon], isAiming });
      },
    }),
    get isLimp() {
      return limp.isLimp;
    },
    lyingWeapons: () => [
      ...weapons.flatMap(({ id }) => (lost.has(id) ? [{ name: id as HoldableName, position: drops.get(id)!.position }] : [])),
      ...(pack?.carry.phase === 'loose' ? [{ name: 'backpack' as const, position: pack.loose.position }] : []),
    ],
    toggleBackpack: () => pack?.carry.toggle(),
    wear(chosen: BackpackName) {
      if (!pack) return;
      undressPack();
      pack = dressPack(chosen);
    },
    get hasAwakeLoose() {
      return (pack?.loose.isAwake ?? false) || [...drops.values()].some((drop) => drop.isAwake);
    },
    weaponIn: (slot) => weaponIn(slot, kept, lost) as HoldableName | undefined,
    showSpares(counts: Readonly<Partial<Record<HoldableName, number>>>) {
      spares = weapons.map(({ id, holdable }) => counts[id as HoldableName] ?? holdable.spares.count);
    },
    dropHeld() {
      if (!limp.isUp) return;
      body.walker.carry?.drop();
      if (pack && pack.carry.phase !== 'worn') return dropPack();
      if (!holding.id) return;
      lost.add(holding.id);
      drops.get(holding.id)!.release(holding.position, holding.turn);
      body.walker.draw?.reset();
      holding.id = '';
    },
    pickUp(name: HoldableName | 'backpack') {
      const { draw } = body.walker;
      if (!limp.isUp || !draw || draw.phase !== 'idle') return;
      if (name === 'backpack') {
        if (pack?.carry.phase !== 'loose') return;
        draw.take(packHandle(pack.data), { position: pack.loose.position, turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), body.walker.heading) });
        isFetchingPack = true;
        return;
      }
      if (!lost.has(name)) return;
      const loose = drops.get(name)!;
      const taken = weapons.flatMap(({ id }) => (id === name || lost.has(id) ? [] : [kept.get(id)!]));
      kept.set(name, freeSlot(HOLDABLES[name].slot, taken));
      draw.keep(HOLDABLES[name], kept.get(name)!);
      draw.take(HOLDABLES[name], loose);
      loose.take();
      lost.delete(name);
    },
    get carrier() {
      const { walker } = body;
      const { carry } = walker;
      if (name !== 'humanoid' || !carry) return null;
      if (!limp.isUp) {
        carry.drop();
        return null;
      }
      // both hands must be free
      const lift: typeof carry.lift = (crate) =>
        (walker.draw?.phase ?? 'idle') === 'idle' && ['worn', 'loose'].includes(pack?.carry.phase ?? 'worn') && carry.lift(crate);
      return { position: walker.position, heading: walker.heading, phase: carry.phase, lift, putDown: carry.putDown };
    },
    get barrel() {
      const held = inHand && limp.isUp && body.walker.draw?.phase === 'out' && body.walker.draw.item === HOLDABLES[inHand] && body.walker.held;
      if (!held) return null;
      const { muzzle, sight } = HOLDABLES[inHand!];
      const at = (point: readonly [number, number, number]) => new Vector3(...point).applyQuaternion(held.turn).add(held.position);
      return { muzzle: at(muzzle), sight: at(sight.rear), way: new Vector3(0, 0, 1).applyQuaternion(held.turn), reloads: held.reloads ?? 0 };
    },
    get sights() {
      if (!isSighting || !limp.isUp || !body.walker.held || body.walker.draw?.phase !== 'out') return null;
      const eye = body.segments.findIndex((segment) => segment.id === 'eyeRight');
      return { eye: aimingEye.copy(poses[eye]!.start), zoom: HOLDABLES[inHand!].sight.zoom };
    },
    draw(camera) {
      viewpoint = camera.position;
      const { walker, debug } = body;
      const claws =
        limp.isUp && walker.paws
          ? walker.paws.filter((paw) => paw.claws > 0).map((paw) => ({ toes: paw.chain.toes, into: paw.normal.clone().negate(), amount: paw.claws }))
          : [];
      body.visual.update(poses, claws);
      const { draw: hands, held } = body.walker;
      const item = weapons.find(({ holdable }) => holdable === hands?.item);
      if (limp.isUp && item && held) {
        holding.position.copy(held.position);
        holding.turn.copy(held.turn);
        holding.id = item.id;
      } else if (!limp.isUp && holding.id) {
        lost.add(holding.id);
        drops.get(holding.id)!.release(holding.position, holding.turn);
        hands?.reset();
        holding.id = '';
      }
      if (limp.isUp && !held) holding.id = '';
      for (const { id, holdable, view } of weapons) {
        const drop = drops.get(id)!;
        if (lost.has(id)) {
          drop.update();
          view.update(drop);
        } else if (item?.id === id && limp.isUp && held) view.update(held);
        else if (item?.id === id && limp.isUp && hands!.mounted) view.update(hands!.mounted);
        // on the ground until the hand has it
        else if (item?.id === id && limp.isUp && hands!.phase === 'stoop') view.update(drop);
        else view.update(slots!(kept.get(id)!, holdable, poses));
      }
      belt?.update(poses, spares);
      if (pack) {
        const now = performance.now();
        const seconds = Math.min(0.05, (now - drawnAt) / 1000);
        drawnAt = now;
        if (isFetchingPack && hands?.phase !== 'stoop') {
          isFetchingPack = false;
          // the hand got to it, else it was called off
          if (hands?.phase === 'release') {
            pack.loose.take();
            pack.carry.grab();
          }
        }
        if (!limp.isUp) dropPack();
        const isFree = (hands?.phase ?? 'idle') === 'idle' && (walker.carry?.phase ?? 'idle') === 'idle';
        pack.carry.update(poses, seconds, isFree);
        if (pack.carry.phase === 'loose') {
          pack.loose.update();
          const { turn, position } = pack.loose;
          pack.view.update({ turn, position: position.clone().sub(new Vector3(...pack.data.shell.at).applyQuaternion(turn)) });
        } else pack.view.update(pack.carry.place);
      }
      if (debug && limp.isUp) physics.update(debug);
      if (isDebug) {
        body.volume.update(poses);
        volumeView.update(body.volume.parts);
        footstepView.update((limp.isUp && walker.footsteps) || []);
      }
    },
    release(pointer) {
      if (limp.isUp) body.walker.release(pointer?.point, pointer?.normal);
    },
    cancelCharge: () => body.walker.cancelCharge(),
    aim: (pointer) =>
      pointer && limp.isUp && !body.walker.isAirborne ? { at: pointer, isReachable: body.walker.canJump(pointer.point, pointer.normal) } : null,
    toggleLimp: () => limp.goLimp(createLimpBody),
    layOnBack() {
      if (!limp.isUp) return;
      const { position, heading: facing } = body.walker;
      const ground = createSurface(rapier, world).groundBelow(position, 0.5, 3) ?? groundAt(position.x, position.z);
      poses = layOnBack(body.segments, body.walker.pose(settings.angles), facing, ground);
      walked = { poses: [...poses], before: [...poses], dt: 1 / 60 };
      limp.goLimp(createLimpBody);
    },
    get canGoUpright() {
      return !!body.walker.setUpright;
    },
    setUpright(isAllowed) {
      body.walker.setUpright?.(isAllowed);
    },
    toggleUpright: () => limp.isUp && (body.walker.toggleUpright?.() ?? false),
    toggleDuck() {
      if (limp.isUp) body.walker.toggleDuck?.();
    },
    letGo() {
      if (limp.isUp) body.walker.letGo();
    },
    setDebug(isOn) {
      isDebug = isOn;
      volumeView.root.visible = isOn;
      footstepView.root.visible = isOn;
      physics.root.visible = isOn && body.debug !== undefined;
      body.debug?.setDebug(isOn);
    },
    holds(wood) {
      if (!limp.isUp) return false;
      const feet = body.segments.flatMap(({ definition }, i) => (FEET.test(definition.name) ? [poses[i]!.end] : []));
      return isMostlyOnWood(feet, wood, HOLD_REACH * scale);
    },
    shift(x, z) {
      body.walker.shift(x, z);
      for (const pose of walked.poses) {
        for (const point of [pose.start, pose.end]) point.set(point.x - x, point.y, point.z - z);
      }
      poses = body.walker.pose(settings.angles);
      limp.shift(x, z);
      for (const drop of drops.values()) drop.shift(x, z);
      pack?.loose.shift(x, z);
    },
    dispose() {
      dropRagdoll();
      body.visual.dispose();
      for (const { view } of weapons) view.dispose();
      for (const drop of drops.values()) drop.take();
      belt?.dispose();
      undressPack();
      physics.root.removeFromParent();
      volumeView.root.removeFromParent();
      footstepView.root.removeFromParent();
    },
  };
}
