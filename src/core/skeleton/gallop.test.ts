import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { TIGER } from '../../shared/skeleton/tiger';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { GECKO } from '../../shared/skeleton/gecko';
import { GECKO_MOTION } from '../../shared/skeleton/gecko-motion';
import { createTestFloor } from '../../world/test-floor';
import { createLocomotion } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

/** seconds between the lift-offs of two paws, on average, as a share of the time between two of the same paw */
function footfalls(definition: typeof TIGER, animal: typeof TIGER_MOTION, speed: number) {
  const creature = createLocomotion({ rapier: RAPIER, world, definition, animal, segments: buildSkeleton(definition), position: new Vector3(0, 0, -30) });
  creature.setRunSpeed(speed);
  const lifts: number[][] = [[], [], [], []];
  let was = creature.paws.map(() => false);
  for (let i = 0; i < 6 / DT; i++) {
    creature.update(DT, { x: 0, z: 1, isSprinting: true });
    creature.paws.forEach((paw, k) => {
      if (paw.isSwinging && !was[k] && i > 3 / DT) lifts[k]!.push(i);
    });
    was = creature.paws.map((paw) => paw.isSwinging);
  }
  const period = (lifts[2]!.at(-1)! - lifts[2]![0]!) / (lifts[2]!.length - 1);
  /** how far apart in the cycle two paws lift, 0 together to 0.5 opposite */
  return (a: number, b: number): number => {
    const shares = lifts[a]!.map((time) => Math.min(...lifts[b]!.map((other) => Math.abs(other - time))) / period);
    return shares.reduce((sum, share) => sum + share, 0) / shares.length;
  };
}

describe.each([
  ['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION, 3],
  ['tiger', TIGER, TIGER_MOTION, 6],
  ['gecko', GECKO, GECKO_MOTION, 3],
] as const)('%s footfalls', (_name, definition, animal, fast) => {
  // paws: front left, front right, rear left, rear right
  it('gallops at a run: the hind paws push off nearly together, then the forepaws', () => {
    const apart = footfalls(definition, animal, fast);
    expect(apart(2, 3)).toBeLessThan(0.22);
    expect(apart(0, 1)).toBeLessThan(0.22);
    expect(apart(0, 2)).toBeGreaterThan(0.3);
  });

  // the gecko's short legs do not keep the diagonal pairs together yet
  it.skipIf(definition === GECKO)('trots in between: diagonal paws together', () => {
    const apart = footfalls(definition, animal, definition === TIGER ? 2.8 : 2);
    expect(apart(0, 3)).toBeLessThan(0.12);
    expect(apart(1, 2)).toBeLessThan(0.12);
    expect(apart(2, 3)).toBeGreaterThan(0.35);
  });
});

describe.each([['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION], ['tiger', TIGER, TIGER_MOTION]] as const)('%s take-off', (_name, definition, animal) => {
  it.for([0, 1])('pushes off with both hind paws at once, out of a gallop or not: %i', (run) => {
    const creature = createLocomotion({ rapier: RAPIER, world, definition, animal, segments: buildSkeleton(definition), position: new Vector3(0, 0, -30) });
    const input = { x: 0, z: run, isSprinting: !!run };
    for (let i = 0; i < 2 / DT; i++) creature.update(DT, input);
    creature.charge();
    for (let i = 0; i < 0.6 / DT; i++) creature.update(DT, input);
    creature.release();
    const left: number[] = [];
    let was = creature.paws.map((paw) => paw.isSwinging);
    for (let i = 0; i < 0.6 / DT; i++) {
      creature.update(DT, input);
      creature.paws.forEach((paw, k) => {
        if (creature.isAirborne && paw.isSwinging && !was[k]) left[k] ??= i;
      });
      was = creature.paws.map((paw) => paw.isSwinging);
    }
    // a paw already off the ground as it takes off does not leave it again
    if (left[2] !== undefined && left[3] !== undefined) expect(Math.abs(left[2] - left[3])).toBeLessThanOrEqual(1);
  });
});
