import { describe, expect, it } from 'vitest';
import { bindHumanoid, loadHumanoidBody } from '../app/body-library';
import { createPreview, type Movement } from './preview';

const bind = bindHumanoid();
const net = loadHumanoidBody(bind);

/** how far ahead and how high the middle of the body gets in so many seconds */
async function play(movement: Movement, seconds: number) {
  const preview = await createPreview('humanoid', net, bind, movement);
  preview.update(0);
  const start = preview.center.clone();
  let highest = start.y;
  for (let time = 0; time < seconds; time += 1 / 60) {
    preview.update(1 / 60);
    highest = Math.max(highest, preview.center.y);
  }
  const end = preview.center.clone();
  preview.dispose();
  return { ahead: end.z - start.z, rise: highest - start.y, height: end.y - start.y };
}

describe('humanoid preview', () => {
  it('walks, and runs further in the same time', async () => {
    const walk = await play('walk', 5);
    const run = await play('run', 5);
    expect(walk.ahead).toBeGreaterThan(3);
    expect(run.ahead).toBeGreaterThan(walk.ahead * 1.5);
  });

  it('jumps', async () => {
    expect((await play('jump', 6)).rise).toBeGreaterThan(0.2);
  });

  it('climbs the wall and stays on top of it', async () => {
    // on all fours its centre sits lower over the wall than standing
    expect((await play('climb', 11.5)).height).toBeGreaterThan(3.5);
  });
});
