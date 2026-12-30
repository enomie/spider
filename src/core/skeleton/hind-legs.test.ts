import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { GECKO } from '../../shared/skeleton/gecko';
import { GECKO_MOTION } from '../../shared/skeleton/gecko-motion';
import { createGecko } from './gecko-walker';
import { TIGER } from '../../shared/skeleton/tiger';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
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

describe.each([['tiger', TIGER, TIGER_MOTION], ['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION], ['gecko', GECKO, GECKO_MOTION]] as const)('%s hind legs', (_name, definition, animal) => {
  it.for(['gallop', 'standing leap', 'running leap'])('never swing up over the back or the rump: %s', (mode) => {
    const segments = buildSkeleton(definition);
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    const position = new Vector3(0, 0, -30);
    // the gecko moves magnified, so it is built the way it is walked
    const creature = definition === GECKO ? createGecko(RAPIER, world, position) : createLocomotion({ rapier: RAPIER, world, definition, animal, segments, position });
    const input = { x: 0, z: mode === 'standing leap' ? 0 : 1, isSprinting: mode !== 'standing leap' };
    const length = ['thighLeft', 'shankLeft', 'metatarsusLeft'].reduce((sum, id) => sum + segments[at(id)]!.definition.length, 0);
    /** highest a hind foot gets over its hip, in legs, and furthest a thigh turns ahead of and behind straight down */
    let [high, ahead, back] = [-Infinity, 0, 0];
    for (let i = 0; i < 300; i++) {
      if (mode !== 'gallop' && i === 120) creature.charge();
      if (mode !== 'gallop' && i === 160) creature.release();
      creature.update(DT, input);
      const poses = creature.pose();
      if (i < 110) continue;
      for (const side of ['Left', 'Right']) {
        const thigh = poses[at(`thigh${side}`)]!;
        const forward = poses[at('upperArmLeft')]!.start.clone().add(poses[at('upperArmRight')]!.start).multiplyScalar(0.5)
          .sub(poses[at('thighLeft')]!.start.clone().add(poses[at('thighRight')]!.start).multiplyScalar(0.5)).normalize();
        const up = new Vector3(0, 1, 0).addScaledVector(forward, -forward.y).normalize();
        high = Math.max(high, poses[at(`metatarsus${side}`)]!.end.clone().sub(thigh.start).dot(up) / length);
        // sprawled thighs stand out to the sides: ahead and back say nothing about them
        if ('isSprawled' in animal.mover) continue;
        const way = thigh.end.clone().sub(thigh.start);
        const degrees = (Math.atan2(way.dot(forward), -way.dot(up)) * 180) / Math.PI;
        ahead = Math.max(ahead, degrees);
        back = Math.max(back, -degrees);
      }
    }
    // sprawled, a foot comes level with its hip
    expect(high, 'foot over the hip').toBeLessThan('isSprawled' in animal.mover ? 0 : -0.15);
    expect(ahead, 'thigh ahead').toBeLessThan(85);
    expect(back, 'thigh back').toBeLessThan(60);
  });
});
