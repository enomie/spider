import { Color, InstancedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createJuice } from './juice';

const create = () => createJuice(() => ({ height: 0, normal: new Vector3(0, 1, 0) }), { gravity: 9.81 });
const run = (juice: ReturnType<typeof create>, seconds: number) => {
  for (let time = 0; time < seconds; time += 1 / 60) juice.update(1 / 60);
};

describe('juice', () => {
  it('is one mesh that is not drawn while there is none', () => {
    const juice = create();
    const mesh = juice.root.children[0] as unknown as InstancedMesh;
    expect(mesh.visible).toBe(false);
    juice.burst(new Vector3(0, 3, 0), 0.8, new Color('red'));
    juice.burst(new Vector3(4, 3, 0), 0.8, new Color('blue'));
    expect(juice.root.children).toHaveLength(1);
    expect(mesh.visible).toBe(true);
    run(juice, 12);
    expect(juice.count()).toBe(0);
    expect(mesh.visible).toBe(false);
  });

  it('lies on the ground until the ground is blasted away', () => {
    const juice = create();
    juice.burst(new Vector3(0, 1, 0), 0.8, new Color('red'));
    run(juice, 2);
    expect(juice.count()).toBeGreaterThan(0);
    juice.clear(new Vector3(), 20);
    expect(juice.count()).toBe(0);
  });
});
