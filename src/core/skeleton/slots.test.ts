import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../../bench/motion-bench';
import { holdableShapes } from '../../shared/holdable-shape';
import { BACKPACKS } from '../../shared/backpack';
import { createBackFrame } from './back-frame';
import { CARRIED } from './slot-cases';
import { createSlots, freeSlot, weaponIn } from './slots';

describe.each(CARRIED)('the %s in %s', (_name, slotName, holdable) => {
  it('stays clear of trunk and legs, behind or beside the body, walking', { timeout: 120_000 }, async () => {
    let nearest = Infinity;
    let slots: ReturnType<typeof createSlots> | null = null;
    await playRun('humanoid', { seconds: 4, from: [0, 0], input: (time) => ({ x: 0, z: time > 2 ? 1 : 0 }) }, (poses, segments, tick) => {
      slots ??= createSlots(segments);
      if (tick % 10 || tick === 0) return;
      const { position, turn } = slots(slotName, holdable, poses);
      // the bone it hangs on is closest by nature
      const bones = ['lowerBack', 'chest', 'skull', 'thighLeft', 'thighRight']
        .filter((id) => slotName !== 'thigh' || id !== 'thighRight')
        .map((id) => poses[segments.findIndex((segment) => segment.id === id)]!);
      for (const { size, at } of holdableShapes(holdable)) {
        for (let z = -0.5; z <= 0.5; z += 0.1) {
          const point = new Vector3(at[0], at[1], at[2] + z * size[2]).applyQuaternion(turn).add(position);
          for (const { start, end } of bones) {
            for (const share of [0, 0.25, 0.5, 0.75, 1]) nearest = Math.min(nearest, point.distanceTo(start.clone().lerp(end, share)));
          }
        }
      }
    });
    expect(nearest).toBeGreaterThan(0.09);
  });
});

describe.each(CARRIED.filter(([, slot]) => slot !== 'thigh'))('the %s in %s beside the backpack', (_name, slotName, holdable) => {
  it('does not enter it, walking', { timeout: 120_000 }, async () => {
    let inside = 0;
    await playRun('humanoid', { seconds: 4, from: [0, 0], input: (time) => ({ x: 0, z: time > 2 ? 1 : 0 }) }, (poses, segments, tick) => {
      if (tick % 10 || tick === 0) return;
      const { position, turn } = createSlots(segments)(slotName, holdable, poses);
      const toPack = createBackFrame(segments)(poses).invert();
      for (const box of holdableShapes(holdable)) {
        for (let i = 0; i < 125; i++) {
          const share = [i % 5, Math.floor(i / 5) % 5, Math.floor(i / 25)].map((step) => step / 4 - 0.5);
          const point = new Vector3(...box.at.map((middle, axis) => middle + share[axis]! * box.size[axis]!) as [number, number, number])
            .applyQuaternion(turn).add(position).applyMatrix4(toPack);
          for (const pack of Object.values(BACKPACKS)) {
            for (const { size, at } of [pack.shell, ...(pack.extras ?? [])]) {
              if (point.toArray().every((value, axis) => Math.abs(value - at[axis]!) < size[axis]! / 2)) inside++;
            }
          }
        }
      }
    });
    expect(inside).toBe(0);
  });
});

describe('the back slot a weapon goes to', () => {
  it('is the free one, slot 2 first; the thigh weapon keeps its own', () => {
    expect(freeSlot('backLeft', [])).toBe('backRight');
    expect(freeSlot('backLeft', ['thigh', 'backRight'])).toBe('backLeft');
    expect(freeSlot('backRight', ['backLeft'])).toBe('backRight');
    expect(freeSlot('thigh', ['backLeft'])).toBe('thigh');
  });
});

describe('the key of a slot', () => {
  it('takes out what is kept there, nothing if it lies somewhere', () => {
    const kept = new Map([['rifle', 'backLeft'], ['launcher', 'backRight']] as const);
    expect(weaponIn('backRight', kept, new Set())).toBe('launcher');
    expect(weaponIn('backLeft', kept, new Set(['rifle'] as const))).toBeUndefined();
    expect(weaponIn('thigh', kept, new Set())).toBeUndefined();
  });
});
