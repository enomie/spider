import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { armInput } from './armed-input';

const center = new Vector3(1, 1, 1);
const point = new Vector3(11, 2, 1);
const sprint = { x: 0, z: 1, isSprinting: true, facing: { x: 0, z: -1 } };

describe('the input of one armed', () => {
  it('faces what it aims at, not where it goes, and the view when played', () => {
    expect(armInput({ x: 0, z: 1 }, center, point, false, false).input.facing).toEqual({ x: 10, z: 0 });
    expect(armInput(sprint, center, point, true, true).input.facing).toEqual(sprint.facing);
  });

  it('walks while aiming', () => {
    const { input, target } = armInput(sprint, center, point, true, false);
    expect(input.isSprinting).toBe(false);
    expect(target).toBe(point);
  });

  it('carries the weapon where it sprints', () => {
    const { input, target } = armInput(sprint, center, point, false, false);
    expect(input.isSprinting).toBe(true);
    expect(target.x).toBeCloseTo(1);
    expect(target.z).toBeGreaterThan(10);
  });
});
