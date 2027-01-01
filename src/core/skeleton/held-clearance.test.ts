import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LAUNCHER, PISTOL, RIFLE } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';
import { holdableShapes } from '../../shared/holdable-shape';
import type { VolumePart } from '../body-volume';
import { createSkeletonVolume } from './skeleton-volume';
import { AIM_RANGE } from './grip-pose';

/** meters something may reach into the body: flesh gives */
const GIVE = 0.025;
/** meters round the body anchor, where what rests there presses in */
const RESTS = 0.11;
/** ticks per aim: the first also has to draw the weapon */
const SETTLE = 120;
const AIMS = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1], [0, -1], [0, 1]] as const;

const closest = new Vector3();
const local = new Vector3();
/** how deep `point` is inside a part of the body */
const depth = (point: Vector3, part: VolumePart): number => {
  if (part.half) {
    local.copy(point).sub(part.position).applyQuaternion(part.rotation.clone().invert());
    const size = Math.hypot(local.x / part.half.x, local.y / part.half.y, local.z / part.half.z);
    return size >= 1 ? 0 : local.length() * (1 / Math.max(size, 1e-6) - 1);
  }
  const along = closest.subVectors(part.to, part.from);
  const share = Math.min(1, Math.max(0, local.subVectors(point, part.from).dot(along) / along.lengthSq()));
  return Math.max(0, part.radius - point.distanceTo(closest.copy(part.from).addScaledVector(along, share)));
};

describe.each([['pistol', PISTOL], ['rifle', RIFLE], ['launcher', LAUNCHER]] as const)('the body under the %s', (_name, holdable) => {
  it.each([true, false])('lets neither it nor the forearms in, aiming: %s', { timeout: 120_000 }, async (isAiming) => {
    const worst = { held: 0, arm: 0, heldIn: '', armIn: '' };
    let volume: ReturnType<typeof createSkeletonVolume> | null = null;
    await playRun('humanoid', { seconds: (AIMS.length * SETTLE) / 60, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      const [yaw, pitch] = AIMS[Math.min(AIMS.length - 1, Math.floor(i / SETTLE))]!;
      const way = new Vector3(Math.sin(yaw * AIM_RANGE.yaw), Math.sin(pitch * AIM_RANGE.pitch), Math.cos(yaw * AIM_RANGE.yaw));
      walker.hold!({ holdable, isAiming, target: new Vector3(0, 1.55, 0).addScaledVector(way, 20) });
      if (i % SETTLE !== SETTLE - 1 || !walker.held) return;
      volume ??= createSkeletonVolume(segments);
      volume.update(poses);
      const { position, turn } = walker.held;
      const body = volume.parts.filter(({ name }) => /^(pelvis|lowerBack|chest|neck|skull|thigh)/.test(name));
      const rest = holdable.anchor && new Vector3(...holdable.anchor.at).applyQuaternion(turn).add(position);
      for (const { size, at } of holdableShapes(holdable)) {
        for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (let z = -0.5; z <= 0.5; z += 0.05) {
          const point = new Vector3(at[0] + x * size[0], at[1] + y * size[1], at[2] + z * size[2]).applyQuaternion(turn).add(position);
          if (rest && point.distanceTo(rest) < RESTS) continue;
          for (const part of body) {
            const into = depth(point, part);
            if (into > worst.held) [worst.held, worst.heldIn] = [into, part.name];
          }
        }
      }
      for (const id of ['forearmRight', 'forearmLeft']) {
        const { start, end } = poses[segments.findIndex((s) => s.id === id)]!;
        for (const share of [0, 0.25, 0.5, 0.75, 1]) {
          const point = start.clone().lerp(end, share);
          for (const part of body) {
            const into = depth(point, part);
            if (into > worst.arm) [worst.arm, worst.armIn] = [into, `${id} in ${part.name}`];
          }
        }
      }
    });
    expect(worst.held, worst.heldIn).toBeLessThan(GIVE);
    expect(worst.arm, worst.armIn).toBeLessThan(GIVE);
  });
});
