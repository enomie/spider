import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createTestWalker, HUMAN_ON_ALL_FOURS } from '../../app/test-animals';
import { GAIT_DIFFERENCES, mixGaitStyle, NEUTRAL_GAIT_STYLE, type GaitStyle } from '../../shared/skeleton/gait-style';
import { createTestFloor } from '../../world/test-floor';

const BODIES = ['gecko', 'tiger', 'chimpanzee', 'humanoid', HUMAN_ON_ALL_FOURS] as const;

/** walking ahead: how far it got, how far apart the hind paws stand and how far the chest goes from side to side */
async function walk(name: (typeof BODIES)[number], style: GaitStyle) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  const { walker, segments } = createTestWalker(name, {
    rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
  });
  walker.setGaitStyle!(style);
  const chest = segments.findIndex((s) => s.id === 'chest');
  const step = () => walker.update(1 / 60, { x: 0, z: 1 });
  for (let i = 0; i < 120; i++) step();
  const from = walker.center.z;
  let [width, left, right, low, high] = [0, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < 240; i++) {
    step();
    const [a, b] = [walker.paws![2]!.point, walker.paws![3]!.point];
    width += Math.abs(a.x - b.x) / 240;
    const end = walker.pose()[chest]!.end;
    const x = end.x - walker.center.x;
    [left, right] = [Math.min(left, x), Math.max(right, x)];
    [low, high] = [Math.min(low, end.y), Math.max(high, end.y)];
  }
  return { way: walker.center.z - from, width, sway: right - left };
}

describe.each(BODIES)('%s with a gait style', (name) => {
  it('swaggers: feet further apart, the body swaying more', async () => {
    const plain = await walk(name, NEUTRAL_GAIT_STYLE);
    const swagger = await walk(name, mixGaitStyle(NEUTRAL_GAIT_STYLE, [[GAIT_DIFFERENCES.swagger, 1]]));
    // the gecko's sprawled legs are out as far as they reach, so its feet stay where they are
    if (name !== 'gecko') expect(swagger.width).toBeGreaterThan(plain.width * 1.05);
    expect(swagger.sway).toBeGreaterThan(plain.sway * 1.1);
  });

  it('goes quicker motivated', async () => {
    const plain = await walk(name, NEUTRAL_GAIT_STYLE);
    const motivated = await walk(name, mixGaitStyle(NEUTRAL_GAIT_STYLE, [[GAIT_DIFFERENCES.motivated, 1]]));
    expect(motivated.way).toBeGreaterThan(plain.way * 1.15);
  });
});
