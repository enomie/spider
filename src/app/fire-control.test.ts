import { describe, expect, it } from 'vitest';
import { createFireControl } from './fire-control';
import { PISTOL, RIFLE } from './holdables';

const held = { isHeld: true, isPressed: false, reloads: 0 };

describe('the trigger', () => {
  const count = (gun: ReturnType<typeof createFireControl>, seconds: number) => {
    let fired = 0;
    for (let t = 0; t < seconds; t += 1 / 60) if (gun.update(1 / 60, held)) fired++;
    return fired;
  };

  it('fires once a pull, or on and on if automatic', () => {
    expect(count(createFireControl(PISTOL), 1)).toBe(1);
    expect(count(createFireControl(RIFLE), 1)).toBeGreaterThan(5);
  });

  it('empty, asks for a magazine and is full once the hands have put one in', () => {
    const gun = createFireControl(RIFLE);
    count(gun, 20);
    expect(gun.rounds).toBe(0);
    expect(gun.isReloading).toBe(true);
    gun.update(1 / 60, { isHeld: false, isPressed: false, reloads: 1 });
    expect(gun.rounds).toBe(RIFLE.fire.rounds);
    expect(gun.isReloading).toBe(false);
  });

  it('has only the magazines on its belt: empty ones are no use', () => {
    const gun = createFireControl(RIFLE);
    let reloads = 0;
    for (let i = 0; i < 8; i++) {
      count(gun, 20);
      gun.update(1 / 60, { isHeld: false, isPressed: false, reloads: ++reloads });
    }
    expect(gun.magazines).toBe(0);
    expect(gun.rounds).toBe(0);
    expect(gun.isReloading).toBe(false);
  });
});
