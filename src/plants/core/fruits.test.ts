import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hitOrgan, organsWithin, removeOrgans } from './breaking';
import type { PlantOrgan } from './organs';

const fruit = (x: number): PlantOrgan => ({
  node: 1, shape: 'orb', color: '#fff', position: new Vector3(x, 0, 0), direction: new Vector3(0, -1, 0), size: 1, tint: 0.5, roll: 0,
});
const near = fruit(2), far = fruit(5);
const origin = new Vector3(), way = new Vector3(1, 0, 0);

describe('fruits', () => {
  it('are hit nearest first, at their skin', () => {
    const hit = hitOrgan([far, near], origin, way)!;
    expect(hit.organ).toBe(near);
    expect(hit.distance).toBeCloseTo(1.5);
  });

  it('are missed beside and behind the shot', () => {
    expect(hitOrgan([near], origin, new Vector3(0, 1, 0))).toBeNull();
    expect(hitOrgan([near], origin, new Vector3(-1, 0, 0))).toBeNull();
  });

  it('are taken off a plant when a blast touches them', () => {
    const plant = { nodes: [], leaves: [], organs: [near, far] };
    const gone = organsWithin(plant.organs, origin, 1.6);
    expect(gone).toEqual([near]);
    expect(removeOrgans(plant, gone).organs).toEqual([far]);
    expect(plant.organs).toHaveLength(2);
  });
});
