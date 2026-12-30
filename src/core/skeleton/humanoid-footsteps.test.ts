import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAutopilot } from '../../app/autopilot';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { createObstacleCourse } from '../../world/obstacle-course';
import { refreshColliders } from '../../world/refresh-colliders';
import { COURSE_FLOOR, STATIONS } from '../../world/test-course';
import { createSurface } from '../surface';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createObstacleCourse(RAPIER, world, undefined, [COURSE_FLOOR, ...STATIONS.flatMap((s) => s.blocks)]);
  refreshColliders(world);
});

const walk = (id: string) => {
  const station = STATIONS.find((s) => s.id === id)!;
  const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
  return { humanoid, pilot: createAutopilot(station.end) };
};

describe('humanoid footstep plan', () => {
  it('says where and when each foot comes down, on level ground', () => {
    const { humanoid } = walk('flat');
    for (let i = 0; i < 2 / DT; i++) humanoid.update(DT, { x: 0, z: 1 });
    const planned = humanoid.footsteps.filter((step) => step.time > 0.1).slice(0, 4);
    expect(planned.length).toBe(4);
    const landed: { foot: number; time: number; point: Vector3 }[] = [];
    let was = humanoid.feet.map((foot) => foot.isSwinging);
    for (let i = 1; i < 3 / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1 });
      humanoid.feet.forEach((foot, k) => {
        if (was[k] && !foot.isSwinging) landed.push({ foot: k, time: i * DT, point: foot.point.clone() });
      });
      was = humanoid.feet.map((foot) => foot.isSwinging);
    }
    for (const step of planned) {
      const real = landed.find((each) => each.foot === step.foot && Math.abs(each.time - step.time) < 0.2);
      expect(real).toBeDefined();
      expect(Math.hypot(real!.point.x - step.point.x, real!.point.z - step.point.z)).toBeLessThan(0.15);
    }
  });

  it.for(['stairs', 'ledge'])('puts footholds where the whole foot has room, on the %s', (id) => {
    const surface = createSurface(RAPIER, world);
    const { humanoid } = walk(id);
    let planned = 0;
    for (let i = 0; i < 9 / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1 });
      if (i % 10 || humanoid.isAirborne) continue;
      for (const { point, heading, isSound } of humanoid.footsteps) {
        if (!isSound) continue;
        planned++;
        for (const along of [-0.17, 0.075]) {
          const end = point.clone().add(new Vector3(Math.sin(heading), 0, Math.cos(heading)).multiplyScalar(along));
          expect(Math.abs(surface.groundBelow(end, 0.3, 0.6)! - point.y)).toBeLessThan(0.04);
        }
      }
    }
    expect(planned).toBeGreaterThan(30);
  });

  it.for([['flat', false], ['flat', true], ['stairs', false], ['ramps', false]] as const)('sets its feet where planned, on the %s (running: %s)', ([id, isSprinting]) => {
    const { humanoid } = walk(id);
    /** the step planned for each foot, taken as late as a swing still follows the plan */
    const planned: (Vector3 | null)[] = [null, null];
    let was = [false, false];
    // counted once it is up to speed: speeding up, a step planned at lift-off is overtaken
    const misses: number[] = [];
    for (let i = 0; i < (isSprinting ? 5 : 8) / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1, isSprinting });
      const steps = humanoid.footsteps;
      humanoid.feet.forEach((foot, k) => {
        // the step of this very swing: where that one is unsound, a later one says nothing about it
        const next = steps.find((step) => step.foot === k);
        // at a flight's end its own step has left the list, and the foot's next one stands in its place
        if (foot.isSwinging && foot.progress < 0.9 && next && next.time > 0.1) planned[k] = next.isSound ? next.point.clone() : null;
        if (was[k] && !foot.isSwinging && planned[k] && i > (isSprinting ? 2 : 1) / DT) misses.push(Math.hypot(foot.point.x - planned[k]!.x, foot.point.z - planned[k]!.z));
        was[k] = foot.isSwinging;
      });
    }
    expect(misses.length).toBeGreaterThan(3);
    const near = misses.filter((miss) => miss < 0.08).length;
    expect(near / misses.length).toBeGreaterThan(0.8);
  });

  it('plans nothing while it stands', () => {
    const { humanoid } = walk('flat');
    for (let i = 0; i < 1 / DT; i++) humanoid.update(DT, { x: 0, z: 0 });
    expect(humanoid.footsteps).toEqual([]);
  });
});
