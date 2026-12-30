import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { lookWay, nextMode, shoulderSpot } from './game-camera';

describe('game camera', () => {
  it('cycles view, third and first person', () => {
    expect([nextMode('view'), nextMode('third'), nextMode('first')]).toEqual(['third', 'first', 'view']);
  });

  it('stands behind the right shoulder', () => {
    const way = lookWay(0, 0);
    const pivot = new Vector3();
    const spot = new Vector3();
    shoulderSpot(new Vector3(0, 1, 0), way, 4, pivot, spot);
    expect(spot.z).toBeLessThan(-2);
    // looking along +z, right is -x
    expect(spot.x).toBeLessThan(0);
    expect(spot.y).toBeGreaterThan(1);
  });
});
