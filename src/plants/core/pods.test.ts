import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hitOrgan, organsWithin } from './breaking';
import type { PlantOrgan } from './organs';

const pods: PlantOrgan = {
  node: 1, shape: 'pods', color: '#fff', position: new Vector3(0, 2, 0), direction: new Vector3(0, -1, 0), size: 1, tint: 0.5, roll: 0,
};

describe('pod fruits', () => {
  it('are hit along their length, not above where they hang', () => {
    const forward = new Vector3(0, 0, -1);
    expect(hitOrgan([pods], new Vector3(0, 1.1, 3), forward)?.organ).toBe(pods);
    expect(hitOrgan([pods], new Vector3(0, 2.4, 3), forward)).toBeNull();
  });
  it('are reached by a blast at their lower end', () => {
    expect(organsWithin([pods], new Vector3(0, 0.8, 0), 0.3)).toEqual([pods]);
  });
});
