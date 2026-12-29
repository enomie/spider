import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreature, TICK } from './creature';

/** further than a foot moves in one tick by swinging; beyond it the foot visibly jumps */
const MOST_PER_TICK = 0.45;

describe('a step', () => {
  it('leaves the ground and comes down onto it without a jerk', async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3() });
    const heights = creature.pose.legs.map(() => [] as number[]);
    for (let tick = 0; tick < 300; tick++) {
      creature.update(TICK, { x: 0, z: 0.4 });
      creature.pose.legs.forEach((leg, i) => heights[i]!.push(leg.foot.y));
    }
    // how much of the whole lift a foot covers in its first and last tick off the ground
    const shares = heights.flatMap((ys) => {
      const ground = Math.min(...ys);
      const top = Math.max(...ys) - ground;
      return ys.flatMap((y, i) => {
        const isOff = (v: number) => v - ground > top * 0.001;
        return i > 30 && isOff(y) !== isOff(ys[i - 1]!) ? [Math.abs(y - ys[i - 1]!) / top] : [];
      });
    });
    expect(shares.length).toBeGreaterThan(20);
    expect(shares.reduce((a, b) => a + b) / shares.length).toBeLessThan(0.08);
  });
});

describe('footfall on obstacles', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  // a sample: rubble, ceiling, pillar and overhang, walking and running
  it.each(([['logs', 0.4], ['ceiling', 1], ['pillar', 1], ['overhang', 0.4]] as const).map(([name, speed]) => ({ name, x: LANES[name], speed })))(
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
