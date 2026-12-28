/** A creature of the kit on the stage: its drawing, its ragdoll and getting up, and what it senses. */
import { Vector3 } from 'three';
import { createCreature, createCreatureRagdoll, snapshotPose, type CreatureDefinition, type CreaturePose } from '../core';
import { createSurface } from '../core/surface';
import { createCreatureVisual } from '../render/creature/creature-visual';
import { createPerceptionView } from '../render/perception-view';
import { SUN_DIRECTION } from '../render/sun';
import { isHeldBy } from '../world/losing-hold';
import type { Actor, ActorContext, Place } from './actor';
import { createLimpState, type LimpBody } from './limp-state';

/** behind the creature, so forward leads to the course */
const VIEW = new Vector3(1.5, 2.28, -4.5);
/** lowest the camera gets above the ground while flying */
const CAMERA_HEIGHT = 0.2;

export function createCreatureActor({ rapier, world, scene, groundAt }: ActorContext, definition: CreatureDefinition, at: Place): Actor {
  const senses = createPerceptionView();
  senses.root.visible = false;
  scene.add(senses.root);
  let isDebug = false;
  const limp = createLimpState();
  /** where it was a frame ago gives the ragdoll its speed */
  let walked: { before: CreaturePose; dt: number } | undefined;

  const build = (place: Place) => {
    const creature = createCreature({ rapier, world, definition, ...place });
    const visual = createCreatureVisual(creature, SUN_DIRECTION);
    creature.setDebug(isDebug);
    scene.add(visual.root);
    return { creature, visual };
  };
  let { creature, visual } = build(at);

  const place = (): Place => {
    const { bodyNodes, orientation } = creature.pose;
    const ahead = new Vector3(0, 0, 1).applyQuaternion(orientation);
    const position = bodyNodes[0]!.clone();
    position.y -= creature.definition.stanceHeight;
    return { position, heading: Math.atan2(ahead.x, ahead.z) };
  };

  const createLimpBody = (): LimpBody => {
    creature.cancelCharge();
    const ragdoll = createCreatureRagdoll({ rapier, world, definition, pose: creature.pose, ...walked });
    return {
      update: (dt) => ragdoll.update(dt),
      get speed() {
        return ragdoll.speed;
      },
      // too few legs left
      get canGetUp() {
        return ragdoll.canGetUp;
      },
      shift: (x, z) => ragdoll.shift(x, z),
      dispose: () => ragdoll.dispose(),
      takeLying() {
        const blend = ragdoll.takeLying();
        const { bodyNodes, legs, orientation } = creature.pose;
        const counts = legs.map((leg) => leg.segmentCount);
        const middle = bodyNodes.reduce((sum, node) => sum.add(node), new Vector3()).divideScalar(bodyNodes.length);
        const [head, tail] = [bodyNodes[0]!, bodyNodes.at(-1)!];
        const facing = head.distanceToSquared(tail) > 0 ? head.clone().sub(tail) : new Vector3(0, 0, 1).applyQuaternion(orientation);
        const heading = Math.atan2(facing.x, facing.z);
        // built anew there
        return () => {
          walked = undefined;
          const ground = createSurface(rapier, world).groundBelow(middle, 0.5, 3) ?? middle.y;
          visual.dispose();
          ({ creature, visual } = build({ position: middle.setY(ground), heading }));
          // legs that were off stay off
          counts.forEach((count, leg) => creature.sever(leg, count));
          return blend(creature.pose, ground);
        };
      },
    };
  };

  return {
    place,
    view: VIEW,
    markerScale: 1,
    hasDebug: true,
    get center() {
      return creature.pose.bodyNodes[0]!;
    },
    get height() {
      return creature.definition.stanceHeight;
    },
    get target() {
      return { creature, visual };
    },
    get isUp() {
      return limp.isUp;
    },
    get isFlying() {
      return creature.mode === 'flying';
    },
    focus(camera) {
      const floor = creature.mode === 'flying' ? groundAt(camera.position.x, camera.position.z) + CAMERA_HEIGHT : undefined;
      return { point: creature.pose.bodyNodes[0]!, floor };
    },
    update(dt, input, pointer, camera, isCharging) {
      if (limp.update(dt)) return;
      if (isCharging) creature.charge(pointer?.point);
      // at the pointer, without one at the viewer
      creature.look(pointer?.point ?? camera.position);
      if (dt > 0) walked = { before: snapshotPose(creature.pose), dt };
      creature.update(dt, input);
      if (creature.takeImpact()) limp.goLimp(createLimpBody);
    },
    draw(camera) {
      visual.update(camera.position);
      if (isDebug) senses.update(creature.perception);
    },
    release(pointer) {
      if (limp.isUp) creature.release(pointer);
    },
    cancelCharge: () => creature.cancelCharge(),
    aim: (pointer) =>
      pointer && limp.isUp && creature.mode === 'attached' ? { at: pointer, isReachable: creature.canJump(pointer.point, pointer.normal) } : null,
    toggleLimp: () => limp.toggle(createLimpBody),
    letGo() {
      if (!limp.isUp) return;
      creature.cancelCharge();
      creature.letGo();
    },
    setDebug(isOn) {
      isDebug = isOn;
      senses.root.visible = isOn;
      creature.setDebug(isOn);
    },
    holds: (wood) => isHeldBy(creature, wood),
    shift(x, z) {
      creature.shift(x, z);
      limp.shift(x, z);
      walked = undefined;
    },
    dispose() {
      limp.drop();
      visual.dispose();
      senses.root.removeFromParent();
    },
  };
}
