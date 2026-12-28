import { InstancedMesh, Matrix4, Object3D, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { dropShape } from './drop-geometry';
import { createInstancePool, type PoolLook } from './instance-pool';

const LOOK: PoolLook = { skin: 'wet', color: 0x222222, roughness: 0.5 };
const SHAPE = dropShape({ ratio: 4, curve: 1 });
const placed = (x: number) => {
  const place = new Object3D();
  place.position.set(x, 0, 0);
  return place;
};
const meshes = (pool: ReturnType<typeof createInstancePool>) =>
  pool.root.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
const xOf = (mesh: InstancedMesh, i: number) => {
  const matrix = new Matrix4();
  mesh.getMatrixAt(i, matrix);
  return new Vector3().setFromMatrixPosition(matrix).x;
};
const create = () => createInstancePool(new Vector3(0, 1, 0));

describe('instance pool', () => {
  it('draws tips of the same shape and look in one instanced mesh', () => {
    const pool = create();
    pool.take(SHAPE, LOOK).set(placed(1));
    pool.take(dropShape({ ratio: 4.001, curve: 1 }), { ...LOOK }).set(placed(2));
    expect(meshes(pool)).toHaveLength(1);
    expect(meshes(pool)[0]!.count).toBe(2);
  });

  it('keeps another shape or color apart', () => {
    const pool = create();
    pool.take(SHAPE, LOOK);
    pool.take(dropShape({ ratio: 4, curve: 2 }), LOOK);
    pool.take(SHAPE, { ...LOOK, color: 0x884422 });
    expect(meshes(pool)).toHaveLength(3);
  });

  it('grows without losing what was placed', () => {
    const pool = create();
    for (let i = 0; i < 40; i++) pool.take(SHAPE, LOOK).set(placed(i));
    const [mesh] = meshes(pool);
    expect(meshes(pool)).toHaveLength(1);
    expect(mesh!.count).toBe(40);
    expect([xOf(mesh!, 0), xOf(mesh!, 39)]).toEqual([0, 39]);
  });

  it('closes the gap of a released tip and drops an empty mesh', () => {
    const pool = create();
    const [first, second] = [1, 2].map((x) => {
      const tip = pool.take(SHAPE, LOOK);
      tip.set(placed(x));
      return tip;
    });
    first!.release();
    expect(meshes(pool)[0]!.count).toBe(1);
    expect(xOf(meshes(pool)[0]!, 0)).toBe(2);
    second!.set(placed(3));
    expect(xOf(meshes(pool)[0]!, 0)).toBe(3);
    second!.release();
    expect(meshes(pool)).toHaveLength(0);
  });

  it('copies a tip where it was placed last, even while hidden', () => {
    const tip = create().take(SHAPE, LOOK);
    tip.set(placed(5));
    tip.hide();
    const copy = tip.copy();
    expect(copy.position.x).toBe(5);
    expect(copy.count).toBe(1);
  });
});
