import { Vector3, type InstancedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { createSplinters } from './splinters';

const create = () => createSplinters(() => 0, { gravity: 9.81 });
const drawn = (splinters: ReturnType<typeof create>) => (splinters.root.children as unknown as InstancedMesh[]).reduce((sum, mesh) => sum + mesh.count, 0);

describe('splinters', () => {
  it('draw all ends and all chips with one mesh each', () => {
    const splinters = create();
    splinters.end(new Vector3(), new Vector3(0, 1, 0), 0.3);
    splinters.end(new Vector3(2, 0, 0), new Vector3(1, 0, 0), 0.3);
    splinters.burst(new Vector3(0, 2, 0), new Vector3(1, 0, 0), 0.3, 10);
    expect(splinters.root.children).toHaveLength(2);
    expect(splinters.count()).toBe(10);
    expect(drawn(splinters)).toBeGreaterThan(10);
  });

  it('take a removed end away and keep the other', () => {
    const splinters = create();
    const first = splinters.end(new Vector3(), new Vector3(0, 1, 0), 0.3);
    splinters.end(new Vector3(2, 0, 0), new Vector3(0, 1, 0), 0.3);
    const both = drawn(splinters);
    first.remove();
    expect(drawn(splinters)).toBe(both / 2);
  });

  it('lose their chips after a while, not their ends', () => {
    const splinters = create();
    splinters.end(new Vector3(), new Vector3(0, 1, 0), 0.3);
    splinters.burst(new Vector3(0, 2, 0), new Vector3(1, 0, 0), 0.3, 5);
    for (let i = 0; i < 200; i++) splinters.update(1 / 60);
    expect(splinters.count()).toBe(0);
    expect(drawn(splinters)).toBeGreaterThan(0);
  });
});
