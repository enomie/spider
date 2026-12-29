/** A creature of the kit on the stage: its drawing, its ragdoll and getting up, and what it senses. */
import { Quaternion, Vector3 } from 'three';
import { createCreature, createCreatureRagdoll, measureLegAngles, snapshotPose, type CreatureDefinition, type CreaturePose } from '../core';
import { createRollOver, WOLF_LIMBER } from '../core/roll-over';
import { createStandUp, hasStoodUp } from '../core/stand-up';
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

  let stance: number[][] = [];

  const build = (place: Place) => {
    const creature = createCreature({ rapier, world, definition, ...place });
    const visual = createCreatureVisual(creature, SUN_DIRECTION);
    creature.setDebug(isDebug);
    // as it stands now, to stand up to
    stance = measureLegAngles(definition, creature.pose);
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
    // only the wolf spider gets up by its own strength so far
    const limber = definition.id === 'wolfSpider' ? WOLF_LIMBER : undefined;
    const ragdoll = createCreatureRagdoll({ rapier, world, definition, pose: creature.pose, limber, ...walked });
    /** while it turns from its back to its belly, and while it pushes itself up from there */
    let roll: ReturnType<typeof createRollOver> | undefined;
    let stand: ReturnType<typeof createStandUp> | undefined;
    let isStanding = false;
    const isOnBack = (): boolean => ragdoll.lean().up < 0.5;
    return {
      update(dt) {
        if (roll && !roll.update(dt)) {
          roll = undefined;
          if (!isOnBack()) stand = createStandUp(ragdoll, stance);
        }
        if (stand && !stand.update(dt)) {
          stand = undefined;
          // one that did not make it stays lying, to try again
          isStanding = hasStoodUp(ragdoll, stance);
        }
        ragdoll.update(dt);
      },
      getUpByItself() {
        if (!limber) return false;
        if (!roll && !stand && !isStanding) {
          if (isOnBack()) roll = createRollOver(ragdoll);
          else stand = createStandUp(ragdoll, stance);
        }
        return !isStanding;
      },
      get isStanding() {
        return isStanding;
      },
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
        const blend = ragdoll.takeLying(isStanding);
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
    layOnBack() {
      if (!limp.isUp) return;
      const { bodyNodes, bodyOrientations, legs, appendages } = creature.pose;
      const middle = bodyNodes[0]!.clone();
      const ahead = new Vector3(0, 0, 1).applyQuaternion(creature.pose.orientation);
      const over = new Quaternion().setFromAxisAngle(ahead, Math.PI);
      for (const point of [...bodyNodes, ...legs.flatMap((leg) => leg.points), ...appendages.flatMap(({ points }) => points)]) {
        point.sub(middle).applyQuaternion(over).add(middle).y += creature.definition.stanceHeight;
      }
      for (const orientation of bodyOrientations) orientation.premultiply(over);
      walked = undefined;
      limp.goLimp(createLimpBody);
    },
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
