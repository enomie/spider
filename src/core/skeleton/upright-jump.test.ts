import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestWalker } from '../../bench/test-animals';
import { createTestWorld } from '../../world/test-world';

const DT = 1 / 60;

describe('jumping on the hind legs', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    world = await createTestWorld(RAPIER);
  });

  const jump = (animal: 'gecko' | 'tiger' | 'chimpanzee' | 'humanoid', isRunning: boolean) => {
    const { walker, segments } = createTestWalker(animal, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    const feet = ['Left', 'Right'].map((side) => segments.findIndex((s) => s.id === `hindToes${side}`));
    const input = { x: 0, z: isRunning ? 1 : 0, isSprinting: isRunning };
    let ground: number[] = [];
    let downBefore = 0;
    let down = 0;
    let takeOffs = 0;
    let landedAt = -1;
    let previous: Vector3[] = [];
    let jolt = 0;
    let lowest = Infinity;
    walker.setUpright!(true);
    /** asked anew each time: an update in between changes the answer */
    const isFlying = (): boolean => walker.isAirborne;
    for (let i = 0; i < 600; i++) {
      if (i === 270) walker.charge();
      if (i === 300) walker.release();
      const was = isFlying();
      walker.update(DT, i < 180 ? { x: 0, z: 0 } : input);
      const poses = walker.pose();
      // bone ends against the body itself, in trunk lengths
      const at = (id: string) => poses[segments.findIndex((s) => s.id === id)]!;
      const trunk = at('chest').start.distanceTo(at('pelvis').start);
      const now = poses.map((p) => p.end.clone().sub(walker.position as Vector3));
      if (i > 240) previous.forEach((p, k) => (jolt = Math.max(jolt, p.distanceTo(now[k]!) / trunk)));
      previous = now;
      lowest = Math.min(lowest, ...poses.map((p) => p.end.y / trunk));
      if (i === 179) ground = feet.map((foot) => poses[foot]!.start.y);
      if (!was && isFlying()) [takeOffs, downBefore] = [takeOffs + 1, down];
      if (was && !isFlying()) landedAt = i;
      down = feet.filter((foot, k) => poses[foot]!.start.y < (k < ground.length ? ground[k]! : Infinity) + segments[foot]!.definition.length).length;
    }
    console.log(animal, isRunning, 'jolt', jolt.toFixed(2), 'lowest', lowest.toFixed(2), 'z', walker.position.z.toFixed(1));
    return { takeOffs, downBefore, landedAt, upright: walker.upright!, z: walker.position.z };
  };

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('leaps from standing off both legs and stays up: %s', (animal) => {
    const result = jump(animal, false);
    expect(result.takeOffs).toBe(1);
    expect(result.downBefore).toBe(2);
    expect(result.landedAt).toBeGreaterThan(0);
    expect(result.upright).toBeGreaterThan(0.95);
  });

  it.each(['gecko', 'tiger', 'chimpanzee', 'humanoid'] as const)('leaps out of its run off one leg and runs on: %s', (animal) => {
    const result = jump(animal, true);
    expect(result.takeOffs).toBe(1);
    expect(result.downBefore).toBe(1);
    expect(result.landedAt).toBeGreaterThan(0);
    expect(result.upright).toBeGreaterThan(0.95);
  });
});
