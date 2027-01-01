import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playRun } from '../../bench/motion-bench';
import { createSlots } from './slots';
import { CARRIED } from './slot-cases';

const TARGET = new Vector3(0, 1.5, 20);

describe.each(CARRIED)('drawing the %s from %s', (name, slotName, holdable) => {
  it('goes from the slot to the hands and back without a jump, clear of head and trunk', { timeout: 120_000 }, async () => {
    const seen: string[] = [];
    let jump = 0;
    let elbowJump = 0;
    let elbow: Vector3 | null = null;
    let atSlot = 0;
    let head = Infinity;
    let trunk = Infinity;
    const before = new Vector3();
    let last: Vector3 | null = null;
    let slots: ReturnType<typeof createSlots> | null = null;
    await playRun('humanoid', { seconds: 7, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, tick, walker) => {
      slots ??= createSlots(segments);
      walker.draw!.keep(holdable, slotName);
      walker.hold!(tick > 30 && tick < 240 ? { holdable, isAiming: false, target: TARGET } : null);
      const { phase } = walker.draw!;
      if (seen.at(-1) !== phase) seen.push(phase);
      const place = walker.held ?? walker.draw!.mounted;
      const slot = slots(slotName, holdable, poses);
      // where it is drawn: in the hand, else in its slot
      const now = (place ?? slot).position.clone();
      if (last) jump = Math.max(jump, now.distanceTo(last));
      if (last && now.distanceTo(last) > 0.1) console.log('J', name, tick, phase, 'weapon', now.distanceTo(last).toFixed(2));
      last = now;
      const bend = poses[segments.findIndex((segment) => segment.id === 'forearmRight')]!.start;
      if (elbow) elbowJump = Math.max(elbowJump, bend.distanceTo(elbow));
      if (elbow && bend.distanceTo(elbow) > 0.08) console.log('J', name, tick, phase, 'elbow', bend.distanceTo(elbow).toFixed(2));
      elbow = bend.clone();
      if (place) {
        const skull = poses[segments.findIndex((segment) => segment.id === 'skull')]!;
        for (const z of [0, 0.5, 1]) {
          const point = new Vector3(0, holdable.muzzle[1], holdable.muzzle[2] * z).applyQuaternion(place.turn).add(place.position);
          head = Math.min(head, point.distanceTo(skull.start.clone().lerp(skull.end, 0.5)));
        }
        // nor through the trunk, on the way round it
        for (const id of ['chest', 'lowerBack']) {
          const { start, end } = poses[segments.findIndex((segment) => segment.id === id)]!;
          for (let z = 0; z <= 1; z += 0.1) {
            const point = new Vector3(0, holdable.muzzle[1], holdable.muzzle[2] * z).applyQuaternion(place.turn).add(place.position);
            for (const share of [0, 0.5, 1]) trunk = Math.min(trunk, point.distanceTo(start.clone().lerp(end, share)));
          }
        }
        if (seen.length === 3 && atSlot === 0) atSlot = walker.held!.position.distanceTo(before.lengthSq() ? before : slot.position);
        before.copy(place.position);
      }
    });
    expect(seen, name).toEqual(['idle', 'reach', 'bring', 'out', 'stow', 'release', 'idle']);
    expect(atSlot).toBeLessThan(0.12);
    expect(jump).toBeLessThan(0.12);
    // the elbow goes round, it does not turn over at once
    expect(elbowJump).toBeLessThan(0.12);
    expect(head).toBeGreaterThan(0.1);
    if (holdable.slot !== 'thigh') expect(trunk).toBeGreaterThan(0.1);
  });
});
