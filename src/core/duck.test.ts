import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestFloor } from '../world/test-floor';
import { TIGER } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { PRESETS } from '../shared/presets';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createCreature } from './creature';
import { createGecko } from './skeleton/gecko-walker';
import { createLocomotion } from './skeleton/locomotion';
import { buildSkeleton } from './skeleton/skeleton';

const DT = 1 / 60;
let world: RAPIER.World;
beforeAll(() => RAPIER.init());
/** a floor of its own for every test, so a roof stands only where it is put */
beforeEach(() => {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

const FROM = 3;
const addRoof = (x: number, underside: number) => {
  world.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.2, 2).setTranslation(x, underside + 0.2, FROM + 2));
  world.step();
};

interface Ducker {
  position: Vector3;
  headroom: { low: number; high: number };
  toggleDuck(): void;
  update(dt: number, input: { x: number; z: number }): void;
  /** the highest point of the front of the trunk over the ground */
  top(): number;
}

const quadruped = (definition: typeof TIGER, animal: typeof TIGER_MOTION) => (x: number): Ducker => {
  const segments = buildSkeleton(definition);
  const walker = createLocomotion({ rapier: RAPIER, world, definition, animal, segments, position: new Vector3(x, 0, 0) });
  return Object.assign(walker, {
    top: () => Math.max(...walker.pose().flatMap((p, i) => (segments[i]!.id.startsWith('tail') ? [] : [p.start.y, p.end.y]))),
  }) as unknown as Ducker;
};
const creature = (definition: CreatureDefinition) => (x: number): Ducker => {
  const it = createCreature({ rapier: RAPIER, world, definition, position: new Vector3(x, 0, 0) });
  return {
    get position() {
      return it.pose.bodyNodes[0]!;
    },
    headroom: it.headroom,
    toggleDuck: () => it.toggleDuck(),
    update: (dt, input) => it.update(dt, input),
    top: () => it.pose.bodyNodes[0]!.y,
  };
};

const ANIMALS: [string, (x: number) => Ducker][] = [
  ['tiger', quadruped(TIGER, TIGER_MOTION)],
  ['chimpanzee', quadruped(CHIMPANZEE, CHIMPANZEE_MOTION)],
  ['gecko', (x) => {
    const gecko = createGecko(RAPIER, world, new Vector3(x, 0, 0));
    return Object.assign(gecko, { top: () => Math.max(...gecko.pose().flatMap((p, i) => (gecko.segments[i]!.id.startsWith('tail') ? [] : [p.start.y]))) }) as unknown as Ducker;
  }],
  ...PRESETS.map((definition, i): [string, (x: number) => Ducker] => [`creature ${i}`, creature(definition)]),
];

function go(animal: Ducker, seconds: number, ahead: number) {
  for (let i = 0; i < seconds / DT; i++) animal.update(DT, { x: 0, z: ahead });
}

describe.each(ANIMALS)('ducking %s', (_, build) => {
  const fresh = (x = -4) => build(x);

  it('goes down and up again', { timeout: 30_000 }, () => {
    const animal = fresh();
    go(animal, 1, 0);
    const up = animal.top();
    animal.toggleDuck();
    go(animal, 1, 0);
    expect(animal.top()).toBeLessThan(up - (animal.headroom.high - animal.headroom.low) * 0.1);
    animal.toggleDuck();
    go(animal, 1, 0);
    expect(animal.top()).toBeGreaterThan(up * 0.85);
  });

  it('walks ducked, slower', { timeout: 30_000 }, () => {
    const [upright, ducked] = [fresh(), fresh(4)];
    ducked.toggleDuck();
    go(upright, 2, 1);
    go(ducked, 2, 1);
    expect(ducked.position.z).toBeLessThan(upright.position.z * 0.85);
    expect(ducked.position.z).toBeGreaterThan(upright.position.z * 0.2);
  });

  it('gets under a low thing only ducked, and stays down there', { timeout: 60_000 }, () => {
    const upright = fresh();
    const { low, high } = upright.headroom;
    const underside = (low + high) / 2;
    addRoof(upright.position.x, underside);
    // a climber may go over it, but not through under it
    let isUnder = false;
    for (let i = 0; i < 8 / DT; i++) {
      upright.update(DT, { x: 0, z: 1 });
      isUnder ||= upright.position.z > FROM + 0.5 && upright.position.y < underside;
    }
    expect(isUnder).toBe(false);

    const animal = fresh(8);
    addRoof(animal.position.x, underside);
    go(animal, 1, 0);
    const up = animal.top();
    animal.toggleDuck();
    for (let i = 0; i < 90 / DT && animal.position.z < FROM + 1.5; i++) animal.update(DT, { x: 0, z: 1 });
    expect(animal.position.z).toBeGreaterThan(FROM);
    const down = animal.top();
    animal.toggleDuck();
    go(animal, 1, 0);
    // still far from standing
    expect(animal.top()).toBeLessThan(up - (up - down) * 0.4);
  });
});
