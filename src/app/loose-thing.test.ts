import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { holdableShapes } from '../shared/holdable-shape';
import { PISTOL } from './holdables';
import { createLooseThing } from './loose-thing';

describe('a pistol let go', () => {
  it.each([1 / 60, 1 / 30])('lies on ground that is only a surface, stepped by %f s', async (step) => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = step;
    const flat = new Float32Array([-5, 0, -5, 5, 0, -5, 5, 0, 5, -5, 0, 5]);
    world.createCollider(RAPIER.ColliderDesc.trimesh(flat, new Uint32Array([0, 2, 1, 0, 3, 2])));
    const pistol = createLooseThing(RAPIER, world, holdableShapes(PISTOL), PISTOL.mass);
    pistol.release(new Vector3(0, 1.4, 0), new Quaternion());
    for (let i = 0; i < 300; i++) world.step();
    pistol.update();
    expect(pistol.position.y).toBeGreaterThan(-0.15);
    expect(pistol.position.y).toBeLessThan(0.3);
  });
});
