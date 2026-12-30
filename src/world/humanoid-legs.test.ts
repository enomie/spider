import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildSkeleton } from '../core/skeleton/skeleton';
import { createUpright } from '../core/skeleton/upright';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { createObstacleCourse } from './obstacle-course';
import { refreshColliders } from './refresh-colliders';
import { COURSE_FLOOR, STATIONS } from './test-course';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((segment) => segment.id === id);
/** fastest a knee turns, degrees per second, and share of a leg's length past which it counts as straight */
const KNEE_SPEED = 500;
const STRAIGHT = 0.985;
/** share of a swing from which the leg reaches out for the ground */
const REACHING = 0.85;

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createObstacleCourse(RAPIER, world, undefined, [COURSE_FLOOR, ...STATIONS.flatMap((s) => s.blocks)]);
  refreshColliders(world);
});

/** the knees over a walk along the stairs station, by what the ground does */
function walkStairs() {
  const station = STATIONS.find((s) => s.id === 'stairs')!;
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
  const zones = new Map<string, { frames: number; fast: number; straight: number; top: number; worst: string }>();
  let last: { y: number; knees: number[] } | null = null;
  for (let i = 0; i < 14 / DT; i++) {
    humanoid.update(DT, { x: 0, z: 1 });
    const poses = humanoid.pose();
    const { y, z } = humanoid.position;
    const legs = ['Left', 'Right'].map((side) => {
      const thigh = poses[at(`thigh${side}`)]!;
      const shank = poses[at(`shank${side}`)]!;
      const upper = thigh.end.clone().sub(thigh.start);
      const lower = shank.end.clone().sub(shank.start);
      return { knee: (upper.angleTo(lower) * 180) / Math.PI, stretch: thigh.start.distanceTo(shank.end) / (upper.length() + lower.length()) };
    });
    const zone = z < 2.5 ? 'flat' : last && y - last.y > 0.002 ? 'up' : last && last.y - y > 0.002 ? 'down' : null;
    if (zone && last && i > 1 / DT) {
      const seen = zones.get(zone) ?? { frames: 0, fast: 0, straight: 0, top: 0, worst: '' };
      zones.set(zone, seen);
      legs.forEach(({ knee, stretch }, k) => {
        const speed = Math.abs(knee - last!.knees[k]!) / DT;
        seen.frames++;
        if (speed > KNEE_SPEED) seen.fast++;
        // reaching out for the heel to strike, a leg is all but straight, as a person's is
        const { isSwinging, progress } = humanoid.feet[k]!;
        if (stretch > STRAIGHT && !(isSwinging && progress > REACHING)) seen.straight++;
        if (speed > seen.top) Object.assign(seen, { top: speed, worst: `${i} swinging ${humanoid.feet[k]!.isSwinging} stretch ${stretch.toFixed(3)} knee ${last!.knees[k]!.toFixed(0)}>${knee.toFixed(0)}` });
      });
    }
    last = { y, knees: legs.map((leg) => leg.knee) };
  }
  return zones;
}

describe('humanoid legs', () => {
  it('bend and straighten without snapping, on the flat, up and down', () => {
    const zones = walkStairs();
    for (const [zone, { frames, fast, straight }] of zones) {
      expect(fast, `${zone}: snapping knees`).toBe(0);
      expect(straight / frames, `${zone}: straight legs`).toBeLessThan(0.03);
    }
  });
});
