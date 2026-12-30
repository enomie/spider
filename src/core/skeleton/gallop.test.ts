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
import { createGecko } from './gecko-walker';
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
  const position = new Vector3(0, 0, -30);
  // the gecko moves magnified, so it is built the way it is walked
  const creature = definition === GECKO ? createGecko(RAPIER, world, position) : createLocomotion({ rapier: RAPIER, world, definition, animal, segments: buildSkeleton(definition), position });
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

  it('trots in between: diagonal paws together', () => {
    const apart = footfalls(definition, animal, definition === TIGER ? 2.8 : 2);
    expect(apart(0, 3)).toBeLessThan(0.12);
    expect(apart(1, 2)).toBeLessThan(0.12);
    expect(apart(2, 3)).toBeGreaterThan(0.35);
  });
});

describe.each([['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION], ['tiger', TIGER, TIGER_MOTION], ['gecko', GECKO, GECKO_MOTION]] as const)('%s take-off', (_name, definition, animal) => {
  // standing, walking and galloping; let go at different points of the stride
  it.for([[0, false, 0], [1, false, 0], [1, false, 0.13], [1, true, 0], [1, true, 0.07], [1, true, 0.21]] as const)(
    'leaps off its hind paws with the forepaws up, going %i, sprinting: %s, after %d s more', ([z, isSprinting, more]) => {
      const position = new Vector3(0, 0, -30);
      // the gecko moves magnified, so it is built the way it is walked
      const creature = definition === GECKO ? createGecko(RAPIER, world, position) : createLocomotion({ rapier: RAPIER, world, definition, animal, segments: buildSkeleton(definition), position });
      const input = { x: 0, z, isSprinting };
      for (let i = 0; i < 2 / DT; i++) creature.update(DT, input);
      creature.charge();
      for (let i = 0; i < (0.6 + more) / DT; i++) creature.update(DT, input);
      creature.release();
      const isDownNow = () => creature.paws.map((paw) => !paw.isSwinging && paw.point.y < paw.rest.height + 0.03);
      let isDown = isDownNow();
      for (let i = 0; i < 1.5 / DT && !creature.isAirborne; i++) {
        isDown = isDownNow();
        creature.update(DT, input);
      }
      expect(creature.isAirborne).toBe(true);
      // forepaws away, both hind paws braced
      expect(isDown).toEqual([false, false, true, true]);
    });
});

describe.each([['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION], ['tiger', TIGER, TIGER_MOTION]] as const)('%s leap', (_name, definition, animal) => {
  it('really leaves the ground after a short tap, nose first up and then down', () => {
    const creature = createLocomotion({ rapier: RAPIER, world, definition, animal, segments: buildSkeleton(definition), position: new Vector3(0, 0, -30) });
    creature.charge();
    creature.update(DT, { x: 0, z: 0 });
    creature.release();
    const start = creature.center.y;
    const nose: number[] = [];
    let top = 0;
    for (let i = 0; i < 2 / DT; i++) {
      creature.update(DT, { x: 0, z: 0 });
      if (!creature.isAirborne) continue;
      top = Math.max(top, creature.center.y - start);
      // the body's up leans back as the nose lifts
      nose.push(-creature.up.z);
    }
    expect(top).toBeGreaterThan(0.12);
    expect(Math.max(...nose)).toBeGreaterThan(0.12);
    expect(Math.min(...nose)).toBeLessThan(-0.05);
  });
});

describe.each([['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION], ['tiger', TIGER, TIGER_MOTION]] as const)('%s coming down from a leap', (_name, definition, animal) => {
  it.each([0, 1])('reaches its forepaws to the ground first, hind legs drawn up, going %d', (z) => {
    const segments = buildSkeleton(definition);
    const creature = createLocomotion({ rapier: RAPIER, world, definition, animal, segments, position: new Vector3(0, 0, -30) });
    const input = { x: 0, z, isSprinting: z > 0 };
    for (let i = 0; i < 90; i++) creature.update(DT, input);
    creature.charge();
    for (let i = 0; i < 40; i++) creature.update(DT, input);
    creature.release();
    let last: number[] = [];
    let hasFlown = false;
    for (let i = 0; i < 3 / DT; i++) {
      creature.update(DT, input);
      if (creature.isAirborne) {
        hasFlown = true;
        last = creature.paws.map((paw) => paw.point.y);
      } else if (hasFlown) break;
    }
    const [frontLeft, frontRight, hindLeft, hindRight] = last as [number, number, number, number];
    expect(Math.max(frontLeft, frontRight)).toBeLessThan(Math.min(hindLeft, hindRight) - 0.05);
  });
});

describe('gecko gallop to the eye', () => {
  it('leaps along: long strides, the body rising and the back bending', () => {
    const creature = createGecko(RAPIER, world, new Vector3(0, 0, -30));
    const at = (id: string) => creature.segments.findIndex((segment) => segment.id === id);
    const lifts: number[] = [];
    const bend: number[] = [];
    const height: number[] = [];
    let was = false;
    for (let i = 0; i < 6 / DT; i++) {
      creature.update(DT, { x: 0, z: 1, isSprinting: true });
      const poses = creature.pose();
      if (i < 3 / DT) continue;
      const hind = creature.paws[2]!.isSwinging;
      if (hind && !was) lifts.push(i);
      was = hind;
      const hip = poses[at('thighLeft')]!.start;
      // how the back curves: the rear of the trunk against the front of it
      const [rear, front] = ['pelvis', 'chest'].map((id) => poses[at(id)]!.end.clone().sub(poses[at(id)]!.start).normalize()) as [Vector3, Vector3];
      bend.push(Math.atan2(front.y, front.z) - Math.atan2(rear.y, rear.z));
      height.push(hip.y);
    }
    const length = creature.segments[at('thighLeft')]!.definition.length;
    expect(((lifts.at(-1)! - lifts[0]!) / (lifts.length - 1)) * DT).toBeGreaterThan(0.2);
    expect(Math.max(...height) - Math.min(...height)).toBeGreaterThan(length * 0.15);
    expect(Math.max(...bend) - Math.min(...bend)).toBeGreaterThan(0.08);
  });
});
