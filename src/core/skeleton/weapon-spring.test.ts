import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createWeaponSpring } from './weapon-spring';

const still = { mass: 1, push: new Vector3(), turnYaw: 0, turnPitch: 0, isAiming: true };
const run = (spring: ReturnType<typeof createWeaponSpring>, seconds: number) => {
  let most = { back: 0, up: 0 };
  let last = spring.step(0, still);
  for (let t = 0; t < seconds; t += 1 / 60) {
    last = spring.step(1 / 60, still);
    most = { back: Math.max(most.back, -last.offset.z), up: Math.max(most.up, last.pitch) };
  }
  return { most, last };
};

describe('a held mass on its springs', () => {
  it('jumps back and up from a shot and settles', () => {
    const spring = createWeaponSpring();
    spring.kick(0.6, 2);
    const { most, last } = run(spring, 1);
    expect(most.back).toBeGreaterThan(0.005);
    expect(most.up).toBeGreaterThan(0.02);
    expect(Math.abs(last.offset.z)).toBeLessThan(0.001);
    expect(Math.abs(last.pitch)).toBeLessThan(0.004);
  });

  it('stays behind a push of the body, a heavy one further', () => {
    const lag = (mass: number) => {
      const spring = createWeaponSpring();
      let at = 0;
      for (let i = 0; i < 60; i++) at = spring.step(1 / 60, { ...still, mass, push: new Vector3(0, 3, 0) }).offset.y;
      return -at;
    };
    expect(lag(1)).toBeGreaterThan(0.002);
    expect(lag(10)).toBeGreaterThan(lag(1) * 2);
  });
});
