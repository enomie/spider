import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateDefinition } from '../shared/creature-definition';
import { METAL_SPIDER as SHIPPED_METAL_SPIDER } from '../shared/metal-spider';
import { PRESETS } from '../shared/presets';
import { atModelSize } from '../shared/creature-scale';
import { createCreature, TICK } from './creature';

const METAL_SPIDER = atModelSize(SHIPPED_METAL_SPIDER);

/** largest visible gap between a foot and where it is meant to be */
const SLIP = 0.05;

describe('metal spider', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('is a buildable preset with a dome, a pod and four legs', () => {
    expect(PRESETS).toContain(SHIPPED_METAL_SPIDER);
    expect(validateDefinition(METAL_SPIDER)).toEqual([]);
    expect(METAL_SPIDER.body.map(({ shape }) => shape)).toEqual(['dome', 'pod']);
    expect(METAL_SPIDER.legs).toHaveLength(2);
  });

  it('keeps its feet in place at its shipped size, on open ground', () => {
    const open = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    open.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    open.step();
    const creature = createCreature({ rapier: RAPIER, world: open, definition: SHIPPED_METAL_SPIDER });
    let slip = 0;
    for (let time = 0; time < 3; time += TICK) {
      creature.update(TICK, { x: 0, z: 1 });
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    expect(slip).toBeLessThan(SLIP * SHIPPED_METAL_SPIDER.scale!);
  });
});
