import RAPIER from '@dimforge/rapier3d-simd-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER } from '../shared/presets';
import { createCreature, TICK, type Creature, type MoveInput } from './creature';

const { speed } = WOLF_SPIDER.movement;
/** largest visible gap between a foot and where it is meant to be, in leg lengths, as in footwork.test.ts */
const SLIP = 0.03;
const LEG = WOLF_SPIDER.legs[0]!.segments.reduce((sum, segment) => sum + segment.length, 0);
/** longest a sharp change of direction may take every foot off the floor at once, seconds */
const HOP = 0.1;
/** a foot higher than this above the floor is off the ground */
const LIFTED = 0.01;

describe('running creature', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
    world.step();
  });

  const create = () => createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER });

  /** runs tick by tick and reports the worst values seen */
  const run = (creature: Creature, seconds: number, input: (time: number) => MoveInput) => {
    let slip = 0;
    let slide = 0;
    let airborne = 0;
    let hop = 0;
    const before = creature.pose.legs.map((leg) => ({ foot: leg.foot.clone(), isSwinging: leg.isSwinging }));
    for (let time = 0; time < seconds; time += TICK) {
      creature.update(TICK, input(time));
      creature.pose.legs.forEach((leg, i) => {
        const last = before[i]!;
        slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
        // one tick after landing still blends out of the swing
        if (!leg.isSwinging && !last.isSwinging) slide = Math.max(slide, leg.foot.distanceTo(last.foot));
        last.foot.copy(leg.foot);
        last.isSwinging = leg.isSwinging;
      });
      hop = creature.pose.legs.every((leg) => leg.foot.y > LIFTED) ? hop + TICK : 0;
      airborne = Math.max(airborne, hop);
    }
    return { slip, slide, airborne };
  };

  it('reaches top speed quickly', () => {
    const creature = create();
    run(creature, 0.25, () => ({ x: 0, z: 1 }));
    const start = creature.pose.bodyNodes[0]!.z;
    run(creature, 1, () => ({ x: 0, z: 1 }));
    expect(creature.pose.bodyNodes[0]!.z - start).toBeCloseTo(speed, 0);
  });

  it.each([
    ['straight ahead', () => ({ x: 0, z: 1 })],
    ['slowly', () => ({ x: 0, z: 0.15 })],
    ['in circles', (time: number) => ({ x: Math.sin(time * 3), z: Math.cos(time * 3) })],
    ['back and forth', (time: number) => ({ x: 0, z: Math.floor(time * 2) % 2 === 0 ? 1 : -1 })],
    ['with sharp turns', (time: number) => (Math.floor(time * 1.5) % 2 === 0 ? { x: 0, z: 1 } : { x: 1, z: 0 })],
  ])('keeps its feet where they belong running %s', (_name, input) => {
    const { slip, slide, airborne } = run(create(), 3, input);
    expect(slip).toBeLessThan(SLIP * LEG);
    expect(slide).toBeLessThan(1e-6);
    expect(airborne).toBeLessThan(HOP);
  });

  it('stops and settles with all feet down', () => {
    const creature = create();
    run(creature, 1, () => ({ x: 1, z: 0 }));
    run(creature, 1, () => ({ x: 0, z: 0 }));
    const feet = creature.pose.legs.map((leg) => leg.foot.clone());
    run(creature, 0.5, () => ({ x: 0, z: 0 }));
    creature.pose.legs.forEach((leg, i) => {
      expect(leg.isSwinging).toBe(false);
      expect(leg.foot.distanceTo(feet[i]!)).toBe(0);
    });
  });

  it('moves the same at any frame rate', () => {
    const [fine, coarse] = [create(), create()];
    for (let i = 0; i < 120; i++) fine.update(1 / 120, { x: 0, z: 1 });
    for (let i = 0; i < 30; i++) coarse.update(1 / 30, { x: 0, z: 1 });
    expect(coarse.pose.bodyNodes[0]!.distanceTo(fine.pose.bodyNodes[0]!)).toBeLessThan(speed * TICK * 2);
  });
});
