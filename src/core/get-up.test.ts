import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { createCreaturePostureSense } from './creature-posture';
import { createCreatureRagdoll, measureLegAngles, snapshotPose } from './creature-ragdoll';
import { createGetUp } from './get-up';
import { WOLF_LIMBER } from './roll-over';

const FRAME = 1 / 60;

describe('getting up by its own strength', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('takes a wolf spider on its belly straight to standing', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const standing = measureLegAngles(WOLF_SPIDER, creature.pose);
    const snapshot = snapshotPose(creature.pose);
    const sense = createCreaturePostureSense(RAPIER, world, WOLF_SPIDER);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose: snapshot, limber: WOLF_LIMBER });
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
    const gettingUp = createGetUp(ragdoll, standing, () => sense(snapshot));
    let seconds = 0;
    for (; gettingUp.update(FRAME) && seconds < 10; seconds += FRAME) ragdoll.update(FRAME);
    expect(gettingUp.isStanding).toBe(true);
    expect(seconds).toBeLessThan(5);
    ragdoll.dispose();
  }, 60_000);

  /** let fall turned `degrees` about its long axis, then got up: how it lay, the lowest it got, the hardest a muscle pulled */
  const getUpTilted = (degrees: number) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const standing = measureLegAngles(WOLF_SPIDER, creature.pose);
    const pose = snapshotPose(creature.pose);
    const middle = pose.bodyNodes[0]!.clone();
    const over = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (degrees * Math.PI) / 180);
    for (const point of [...pose.bodyNodes, ...pose.legs.flatMap((leg) => leg.points), ...pose.appendages.flatMap((a) => a.points)]) {
      point.sub(middle).applyQuaternion(over).add(middle).y += WOLF_SPIDER.stanceHeight;
    }
    for (const orientation of pose.bodyOrientations) orientation.premultiply(over);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose, limber: WOLF_LIMBER });
    for (let i = 0; i < 300; i++) ragdoll.update(FRAME);
    const lying = ragdoll.lean().up;
    const sense = createCreaturePostureSense(RAPIER, world, WOLF_SPIDER);
    let lowest = lying;
    let hardest = 0;
    const gettingUp = createGetUp(
      {
        ...ragdoll,
        drive(angleOf, strength) {
          hardest = Math.max(hardest, strength);
          ragdoll.drive(angleOf, strength);
        },
      },
      standing,
      () => sense(pose),
    );
    for (let seconds = 0; gettingUp.update(FRAME) && seconds < 20; seconds += FRAME) {
      ragdoll.update(FRAME);
      lowest = Math.min(lowest, ragdoll.lean().up);
    }
    ragdoll.dispose();
    return { lying, lowest, hardest, isStanding: gettingUp.isStanding };
  };

  it('just stands up when it lies tilted, without the strokes that turn it over', () => {
    const { lying, hardest, isStanding } = getUpTilted(75);
    expect(lying).toBeGreaterThan(0);
    expect(lying).toBeLessThan(0.5);
    expect(isStanding).toBe(true);
    // turning over pulls many times harder than standing up
    expect(hardest).toBeLessThan(1);
  }, 60_000);

  it('turns over after all when standing up would tip it onto its back', () => {
    const { lying, lowest, isStanding } = getUpTilted(-75);
    expect(lying).toBeGreaterThan(0);
    expect(isStanding).toBe(true);
    expect(lowest).toBeGreaterThan(0);
  }, 60_000);
});
