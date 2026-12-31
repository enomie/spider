import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../world/test-floor';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { PRESETS } from '../shared/presets';
import { createCreature } from './creature';
import { createLocomotion } from './skeleton/locomotion';
import { buildSkeleton } from './skeleton/skeleton';

const DT = 1 / 60;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

const view = (x: number, z: number, facing = { x: 0, z: 1 }) => ({ x, z, facing, isFacingView: true });

describe('a tiger facing the view', () => {
  const tiger = () => createLocomotion({ rapier: RAPIER, world, definition: TIGER, animal: TIGER_MOTION, segments: buildSkeleton(TIGER) });
  const go = (animal: ReturnType<typeof tiger>, seconds: number, input: ReturnType<typeof view> & { isSprinting?: boolean }) => {
    for (let i = 0; i < seconds / DT; i++) animal.update(DT, input);
  };

  it('walks backward looking ahead, its planted paws not sliding', () => {
    const animal = tiger();
    let slide = 0;
    const last = animal.paws.map((paw) => ({ point: paw.point.clone(), isSwinging: true }));
    for (let i = 0; i < 4 / DT; i++) {
      animal.update(DT, view(0, -1));
      animal.paws.forEach((paw, k) => {
        if (!paw.isSwinging && !last[k]!.isSwinging) slide = Math.max(slide, paw.point.distanceTo(last[k]!.point));
        last[k]!.point.copy(paw.point);
        last[k]!.isSwinging = paw.isSwinging;
      });
    }
    expect(animal.position.z).toBeLessThan(-1);
    expect(Math.abs(animal.heading)).toBeLessThan(0.15);
    expect(slide).toBeLessThan(0.05);
  });

  it('running, turns to the side it is sent to', () => {
    const animal = tiger();
    go(animal, 3, { ...view(1, 0), isSprinting: true });
    expect(animal.heading).toBeCloseTo(Math.PI / 2, 1);
  });

  it('turns to the view standing, about on the spot', () => {
    const animal = tiger();
    const from = animal.center.clone();
    go(animal, 3, view(0, 0, { x: 1, z: 0 }));
    expect(animal.heading).toBeCloseTo(Math.PI / 2, 0);
    expect(animal.center.distanceTo(from)).toBeLessThan(0.3);
  });
});

describe.each([['spider', PRESETS[0]!], ['crab', PRESETS.find((p) => p.movement.travelAngle)!]])('a %s facing the view', (_, definition) => {
  it.each([['back', 0, -1], ['aside', 1, 0]])('goes %s looking ahead', (_way, x, z) => {
    const creature = createCreature({ rapier: RAPIER, world, definition });
    for (let i = 0; i < 4 / DT; i++) creature.update(DT, view(x, z));
    const ahead = new Vector3(0, 0, 1).applyQuaternion(creature.pose.orientation);
    expect(ahead.z).toBeGreaterThan(0.95);
    const body = creature.pose.bodyNodes[0]!;
    expect(body.x * x + body.z * z).toBeGreaterThan(definition.stanceHeight * 2);
  });
});
