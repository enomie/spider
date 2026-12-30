import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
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

describe.each([['tiger', TIGER, TIGER_MOTION], ['chimpanzee', CHIMPANZEE, CHIMPANZEE_MOTION]] as const)('%s legs in a leap', (_name, definition, animal) => {
  it.each([0, 1])('move with weight, not from place to place, going %d', (z) => {
    const segments = buildSkeleton(definition);
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    const tips = ['frontToesLeft', 'frontToesRight', 'hindToesLeft', 'hindToesRight'].map(at);
    const creature = createLocomotion({ rapier: RAPIER, world, definition, animal, segments, position: new Vector3(0, 0, -30) });
    const input = { x: 0, z, isSprinting: z > 0 };
    let before: Vector3[] = [];
    let moved: Vector3[] = [];
    let worst = 0;
    for (let i = 0; i < 220; i++) {
      if (i === 90) creature.charge();
      if (i === 130) creature.release();
      creature.update(DT, input);
      const poses = creature.pose();
      const hip = poses[at('thighLeft')]!.start;
      const now = tips.map((k) => poses[k]!.end.clone().sub(hip));
      const step = before.length ? now.map((tip, k) => tip.clone().sub(before[k]!)) : [];
      // how much one tick's movement of a toe differs from the one before
      if (creature.isAirborne && moved.length) worst = Math.max(worst, ...step.map((s, k) => s.distanceTo(moved[k]!)));
      [before, moved] = [now, step];
    }
    // the push throws the hips off the planted paws within a tick or two: that much stays
    expect(worst).toBeLessThan(0.14);
  });
});
