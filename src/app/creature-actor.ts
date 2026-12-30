/** A creature of the kit on the stage: its drawing, its ragdoll and getting up, and what it senses. */
import { Quaternion, Vector3 } from 'three';
import { createCreature, createCreatureRagdoll, snapshotPose, type CreatureDefinition, type CreaturePose } from '../core';
import { createGetUp } from '../core/get-up';
import { createSurface } from '../core/surface';
import { createCreatureVisual } from '../render/creature/creature-visual';
import { createCreaturePostureSense } from '../core/creature-posture';
import { createPosture, type PostureReading, type PostureSense } from '../core/posture';
import { createPostureView } from '../render/posture-view';
import { createPerceptionView } from '../render/perception-view';
import { createVolumeView } from '../render/volume-view';
import { describeCreature } from '../core/creature-ragdoll';
import { createCreatureVolume } from '../core/body-volume';
import { SUN_DIRECTION } from '../render/sun';
import { isHeldBy } from '../world/losing-hold';
import type { Actor, ActorContext, Place } from './actor';
import { createLimpState, type LimpBody } from './limp-state';
import { createPostureLegend } from './posture-legend';

/** behind the creature, so forward leads to the course */
const VIEW = new Vector3(1.5, 2.28, -4.5);
/** lowest the camera gets above the ground while flying */
const CAMERA_HEIGHT = 0.2;

export function createCreatureActor({ rapier, world, scene, groundAt }: ActorContext, definition: CreatureDefinition, at: Place): Actor {
  const senses = createPerceptionView();
  senses.root.visible = false;
  scene.add(senses.root);
  const volumeView = createVolumeView();
  scene.add(volumeView.root);
  const postureView = createPostureView(definition.stanceHeight * 0.08);
  scene.add(postureView.root);
  const legend = createPostureLegend();
  const sense = createCreaturePostureSense(rapier, world, definition);
  /** how it lies, read while it is limp */
  let lying: { sense: PostureSense; reading: PostureReading } | undefined;
  let isDebug = false;
  const limp = createLimpState();
  /** where it was a frame ago gives the ragdoll its speed */
  let walked: { before: CreaturePose; dt: number } | undefined;

  /** as it stands, to stand up to */
  let stance: CreaturePose;

  const build = (place: Place) => {
    const creature = createCreature({ rapier, world, definition, ...place });
    const visual = createCreatureVisual(creature, SUN_DIRECTION);
    creature.setDebug(isDebug);
    stance = snapshotPose(creature.pose);
    scene.add(visual.root);
    return { creature, visual, volume: createCreatureVolume(definition, creature.pose) };
  };
  const { creature, visual, volume } = build(at);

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
    const surface = createSurface(rapier, world, definition.scale ?? 1);
    // too few legs left and it stays lying; those that are off stay off
    let gettingUp: ReturnType<typeof createGetUp> | undefined;
    if (ragdoll.canGetUp) {
      const { body, toPoses } = describeCreature(definition, creature.pose);
      const standing = { ...stance, legs: stance.legs.map((leg, i) => ({ ...leg, segmentCount: creature.pose.legs[i]!.segmentCount })) };
      gettingUp = createGetUp({ body, muscles: ragdoll.muscles, standing: toPoses(standing), groundBelow: (point, depth) => surface.groundBelow(point, depth) });
    }
    const posture = createPosture();
    return {
      update(dt) {
        const sensed = sense(creature.pose);
        lying = { sense: sensed, reading: posture.read(sensed, dt) };
        gettingUp?.update(dt);
        ragdoll.update(dt);
      },
      get isStanding() {
        return gettingUp?.isStanding ?? false;
      },
      shift: (x, z) => ragdoll.shift(x, z),
      dispose: () => ragdoll.dispose(),
      takeStanding() {
        return () => {
          walked = undefined;
          creature.takeOver(creature.pose);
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
    eye(out, way) {
      const [, height, length] = definition.body[0]!.size;
      out.copy(creature.pose.bodyNodes[0]!).addScaledVector(way, length / 2);
      out.y += height / 2;
      return out;
    },
    focus(camera) {
      const floor = creature.mode === 'flying' ? groundAt(camera.position.x, camera.position.z) + CAMERA_HEIGHT : undefined;
      return { point: creature.pose.bodyNodes[0]!, floor };
    },
    update(dt, input, pointer, _camera, isCharging) {
      if (limp.update(dt)) return;
      if (isCharging) creature.charge(pointer?.point);
      // at the pointer; without one it looks ahead
      creature.look(pointer?.point ?? null);
      if (dt > 0) walked = { before: snapshotPose(creature.pose), dt };
      creature.update(dt, input);
      if (creature.takeImpact()) limp.goLimp(createLimpBody);
    },
    draw(camera) {
      visual.update(camera.position);
      if (isDebug) {
        senses.update(creature.perception);
        volume.update(creature.pose);
        volumeView.update(volume.parts);
      }
      const shownPosture = isDebug && limp.isLimp ? lying : undefined;
      postureView.root.visible = !!shownPosture;
      if (shownPosture) postureView.update(shownPosture.sense, shownPosture.reading.roles, creature.pose.bodyNodes[0]!);
      legend.update(shownPosture?.reading ?? null);
    },
    release(pointer) {
      if (limp.isUp) creature.release(pointer);
    },
    cancelCharge: () => creature.cancelCharge(),
    aim: (pointer) =>
      pointer && limp.isUp && creature.mode === 'attached' ? { at: pointer, isReachable: creature.canJump(pointer.point, pointer.normal) } : null,
    toggleLimp: () => limp.goLimp(createLimpBody),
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
    toggleDuck() {
      if (limp.isUp) creature.toggleDuck();
    },
    letGo() {
      if (!limp.isUp) return;
      creature.cancelCharge();
      creature.letGo();
    },
    setDebug(isOn) {
      isDebug = isOn;
      senses.root.visible = volumeView.root.visible = isOn;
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
      volumeView.root.removeFromParent();
      postureView.root.removeFromParent();
      legend.dispose();
    },
  };
}
