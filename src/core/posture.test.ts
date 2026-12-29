import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createPosture, type LimbSense } from './posture';

const limb = (side: 1 | -1, over: Partial<LimbSense> = {}): LimbSense => ({ side, isFront: true, end: new Vector3(), isTouching: false, isTrapped: false, ...over });
const lying = (up: number, sideDown: number, limbs: LimbSense[]) => ({
  up: new Vector3(0, up, 0),
  side: new Vector3(0, sideDown, 0),
  limbs,
});

describe('posture', () => {
  it('rolls over the lower side: that one clears, the other pushes or swings', () => {
    const reading = createPosture().read(lying(-1, -0.3, [limb(1), limb(-1, { isTouching: true }), limb(-1)]), 1 / 60);
    expect(reading).toEqual({ posture: 'back', rollSide: 1, roles: ['clear', 'push', 'swing'] });
  });

  it('frees a limb caught under the trunk', () => {
    const reading = createPosture().read(lying(0, -1, [limb(1, { isTrapped: true }), limb(1)]), 1 / 60);
    expect(reading.roles).toEqual(['free', 'clear']);
  });

  it('keeps its roll side while it goes over', () => {
    const posture = createPosture();
    posture.read(lying(-1, -0.5, [limb(1)]), 1 / 60);
    expect(posture.read(lying(-0.7, 0.5, [limb(1)]), 1 / 60).rollSide).toBe(1);
  });

  it('catches itself while tipping onto its belly', () => {
    const posture = createPosture();
    posture.read(lying(0.2, -0.9, [limb(1)]), 1 / 60);
    expect(posture.read(lying(0.4, -0.8, [limb(1)]), 1 / 60).roles).toEqual(['catch']);
  });

  it('plants every limb on its belly before it lifts', () => {
    const posture = createPosture();
    expect(posture.read(lying(1, 0, [limb(1, { isTouching: true }), limb(-1)]), 1 / 60).roles).toEqual(['plant', 'plant']);
    expect(posture.read(lying(1, 0, [limb(1, { isTouching: true }), limb(-1, { isTouching: true })]), 1 / 60).roles).toEqual(['lift', 'lift']);
  });
});
