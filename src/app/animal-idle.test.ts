import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../world/test-floor';
import { createWalker } from './animal-walkers';
import { ANIMAL_NAMES } from './animals';

const DT = 1 / 60;
let world: RAPIER.World;

beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
});

describe.each(ANIMAL_NAMES)('%s standing', (name) => {
  /** stands for two seconds looking at `point`, then tells which way the head points and how the chest lies */
  const stand = (point: Vector3 | null, seconds = 2) => {
    const { walker, segments } = createWalker(name, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
    const at = (id: string) => segments.findIndex((s) => s.id === id);
    const chest: number[] = [];
    let head = new Vector3();
    walker.look(point);
    for (let i = 0; i < seconds / DT; i++) {
      walker.update(DT, { x: 0, z: 0 });
      const poses = walker.pose();
      head = new Vector3(0, 0, 1).applyQuaternion(poses[at('skull')]!.orientation);
      chest.push(poses[at('chest')]!.end.y - poses[at('chest')]!.start.y);
    }
    return { yaw: Math.atan2(head.x, head.z), chest };
  };
  const height = 0.3;

  it('turns its head to what it looks at', () => {
    const left = stand(new Vector3(3, height, 3)).yaw;
    const right = stand(new Vector3(-3, height, 3)).yaw;
    // the difference the short way round, positive to the left
    expect(Math.atan2(Math.sin(left - right), Math.cos(left - right))).toBeGreaterThan(0.3);
  });

  it('breathes', () => {
    const { chest } = stand(null, 6);
    const late = chest.slice(chest.length / 2);
    expect(Math.max(...late) - Math.min(...late)).toBeGreaterThan(1e-4);
  });
});
