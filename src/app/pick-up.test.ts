import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../bench/motion-bench';
import { approach } from './crate-task';
import { HOLDABLES } from './holdables';

describe('a lying rifle', () => {
  it.each([[0.9, 0.6], [-0.5, -0.8], [0.02, 0.03]])('is walked to, taken up and put in its slot, lying at %f %f', { timeout: 120_000 }, async (x, z) => {
    const lying = { position: new Vector3(x, 0.05, z), turn: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2) };
    let asked = { x: 0, z: 0 };
    let way: number | null = null;
    const seen: string[] = [];
    await playRun('humanoid', { seconds: 10, from: [0, 0], input: () => asked }, (_poses, _segments, _tick, walker) => {
      const { phase } = walker.draw!;
      if (seen.at(-1) !== phase) seen.push(phase);
      way ??= Math.atan2(x - walker.position.x, z - walker.position.z);
      asked = { x: 0, z: 0 };
      if (seen.length > 1) return;
      const step = approach(walker, lying.position, way);
      asked = step.input;
      if (step.isThere) walker.draw!.take(HOLDABLES.rifle, lying);
    });
    expect(seen).toEqual(['idle', 'stoop', 'stow', 'release', 'idle']);
  });
});
