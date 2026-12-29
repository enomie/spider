import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature } from './creature';
import { createCreaturePostureSense } from './creature-posture';
import { createCreatureRagdoll, snapshotPose } from './creature-ragdoll';
import { createRollOver, WOLF_LIMBER } from './roll-over';

const FRAME = 1 / 60;

describe('turning over', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  /** on its back on flat ground, tilted and turned in these ways */
  const STARTS = [-0.4, -0.2, 0, 0.2, 0.4].flatMap((tilt) => [0, 1.5, 3].map((heading) => [tilt, heading] as const));

  // it does not succeed from every start yet: this holds what it does, and that no leg goes into the floor
  it('gets a wolf spider from its back to its belly from a good part of its starts', () => {
    let wins = 0;
    let lowest = 0;
    for (const [tilt, heading] of STARTS) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    const pose = snapshotPose(creature.pose);
    const middle = pose.bodyNodes[0]!.clone();
    const over = new Quaternion()
      .setFromAxisAngle(new Vector3(0, 0, 1), Math.PI + tilt)
      .premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading));
    for (const point of [...pose.bodyNodes, ...pose.legs.flatMap((leg) => leg.points), ...pose.appendages.flatMap((a) => a.points)]) {
      point.sub(middle).applyQuaternion(over).add(middle).y += WOLF_SPIDER.stanceHeight;
    }
    for (const orientation of pose.bodyOrientations) orientation.premultiply(over);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition: WOLF_SPIDER, pose, limber: WOLF_LIMBER });
    const up = () => new Vector3(0, 1, 0).applyQuaternion(pose.bodyOrientations[0]!).y;
    for (let i = 0; i < 180; i++) ragdoll.update(FRAME);
        const sense = createCreaturePostureSense(RAPIER, world, WOLF_SPIDER);
    const roll = createRollOver(ragdoll, () => sense(pose));
    while (roll.update(FRAME)) {
      ragdoll.update(FRAME);
      lowest = Math.min(lowest, ...pose.legs.flatMap((leg) => leg.points.map((point) => point.y)));
    }
      if (up() > 0.6) wins++;
      ragdoll.dispose();
    }
    console.info(`turned over from ${wins} of ${STARTS.length} starts, lowest leg point ${lowest.toFixed(3)}`);
    expect(wins).toBeGreaterThanOrEqual(8);
    expect(lowest).toBeGreaterThan(-0.03);
  }, 240_000);
});
