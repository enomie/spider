import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK } from './creature';

/** further than a foot moves in one tick by swinging; beyond it the foot visibly jumps */
const MOST_PER_TICK = 0.45;

describe('footfall on obstacles', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  it.each(Object.entries(LANES).flatMap(([name, x]) => [0.4, 1].map((speed) => ({ name, x, speed }))))(
    'moves no foot in a jump on the $name lane at $speed',
    ({ x, speed }) => {
      const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3(x, 0, 0) });
      const feet = creature.pose.legs.map((leg) => leg.foot.clone());
      let most = 0;
      for (let tick = 0; tick < 600; tick++) {
        creature.update(TICK, { x: 0, z: speed });
        creature.pose.legs.forEach((leg, i) => {
          most = Math.max(most, feet[i]!.distanceTo(leg.foot));
          feet[i]!.copy(leg.foot);
        });
      }
      expect(most).toBeLessThan(MOST_PER_TICK);
    },
  );
});
