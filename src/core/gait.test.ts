import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRESETS, WOLF_SPIDER } from '../shared/presets';
import { createCreature, type Creature } from './creature';
import { adaptGait, legNeighbors } from './gait';

const alternating = [0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0];
const gait = WOLF_SPIDER.gait;
const without = (...lost: number[]) => alternating.map((_, i) => !lost.includes(i));

describe('adapting the gait', () => {
  it('keeps the defined rhythm while no leg is missing', () => {
    expect(adaptGait(gait, alternating, without())).toEqual({ phases: alternating, swingFraction: gait.swingFraction });
  });

  it('never lets two neighbors swing at once, whichever two legs are lost', () => {
    for (let a = 0; a < 8; a++) {
      for (let b = a; b < 8; b++) {
        const isIntact = without(a, b);
        const { phases, swingFraction } = adaptGait(gait, alternating, isIntact);
        for (const [i, j] of legNeighbors(isIntact)) {
          const apart = Math.abs(phases[i]! - phases[j]!);
          expect(Math.min(apart, 1 - apart)).toBeGreaterThanOrEqual(swingFraction - 1e-9);
        }
      }
    }
  });

  it('leaves a wave gait, where neighbors overlap anyway, as it is', () => {
    const wave = [0, 0.5, 0.1, 0.6, 0.2, 0.7];
    expect(adaptGait(gait, wave, [false, true, true, true, true, true]).phases).toEqual(wave);
  });
});

describe('limping', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(500, 0.5, 500));
    world.step();
  });
  const walk = (creature: Creature, frames: number, each: () => void = () => undefined) => {
    for (let i = 0; i < frames; i++) {
      creature.update(1 / 60, { x: 0, z: 1 });
      each();
    }
    return creature.pose.bodyNodes[0]!.z;
  };

  it('keeps neighbors of the remaining legs from swinging together', () => {
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });
    creature.sever(2, 0);
    walk(creature, 60);
    const isIntact = creature.pose.legs.map((_, i) => i !== 2);
    let together = 0;
    const swung = new Set<number>();
    walk(creature, 180, () => {
      creature.pose.legs.forEach((leg, i) => isIntact[i] && leg.isSwinging && swung.add(i));
      for (const [i, j] of legNeighbors(isIntact)) {
        if (creature.pose.legs[i]!.isSwinging && creature.pose.legs[j]!.isSwinging) together++;
      }
    });
    expect(swung.size).toBe(7);
    // a swing may end a moment late, as with all legs: only the handover between turns overlaps
    expect(together / (180 * legNeighbors(isIntact).length)).toBeLessThan(0.1);
  });

  it.each(PRESETS.map((preset) => [preset.id, preset] as const))('%s still gets ahead with two legs less, but slower', (_, definition) => {
    const whole = createCreature({ rapier: RAPIER, world, definition });
    const hurt = createCreature({ rapier: RAPIER, world, definition });
    hurt.sever(0, 0);
    hurt.sever(3, 0);
    const far = walk(whole, 180);
    const short = walk(hurt, 180);
    expect(short).toBeGreaterThan(far * 0.4);
    expect(short).toBeLessThan(far * 0.99);
  });
});
