import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAutopilot } from '../app/autopilot';
import { buildSkeleton } from '../core/skeleton/skeleton';
import { createUpright } from '../core/skeleton/upright';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { createObstacleCourse } from './obstacle-course';
import { refreshColliders } from './refresh-colliders';
import { COURSE_FLOOR, STATIONS } from './test-course';

const DT = 1 / 60;
const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);

let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createObstacleCourse(RAPIER, world, undefined, [COURSE_FLOOR, ...STATIONS.flatMap((s) => s.blocks)]);
  refreshColliders(world);
});

describe('humanoid on the test course', () => {
  it.for(['stairs', 'ledge'])('keeps the toes of a standing foot out of the %s', (id) => {
    const station = STATIONS.find((s) => s.id === id)!;
    const boxes = STATIONS.flatMap((s) => s.blocks).filter((b) => b.size.length === 3 && !b.rotation);
    /** how deep a point is inside the nearest box */
    const depth = (p: Vector3) => Math.max(0, ...boxes.map((b) => Math.min(...[0, 1, 2].map((k) => b.size[k]! / 2 - Math.abs(p.getComponent(k) - b.position[k]!)))));
    const tips = segments.flatMap((s, i) => (/^hind(Tips|ThumbTip)/.test(s.id) ? [{ i, side: s.id.endsWith('Left') ? 0 : 1 }] : []));
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
    const pilot = createAutopilot(station.end);
    let deepest = 0;
    for (let i = 0; i < 30 / DT; i++) {
      const step = pilot.update(DT, humanoid.position, 0.95, true);
      if (step.isDone) break;
      if (step.isCharging) humanoid.charge();
      if (step.isReleasing) humanoid.release();
      humanoid.update(DT, step.input);
      const poses = humanoid.pose();
      for (const { i: tip, side } of tips) {
        if (!humanoid.feet[side]!.isSwinging && !humanoid.isAirborne) deepest = Math.max(deepest, depth(poses[tip]!.end));
      }
    }
    expect(deepest).toBeLessThan(0.025);
  });

  it('walks down the stairs with its feet set ahead of its hips and one always down', () => {
    const station = STATIONS.find((s) => s.id === 'stairs')!;
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
    let was = [false, false];
    let flying = 0;
    const landings: number[] = [];
    for (let i = 0; i < 10 / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1 });
      humanoid.pose();
      const z = humanoid.position.z;
      // the flight that leads down
      const isDescending = z > 7 && z < 9.4;
      if (isDescending && (humanoid.isAirborne || humanoid.feet.every((foot) => foot.isSwinging))) flying++;
      humanoid.feet.forEach((foot, k) => {
        if (isDescending && was[k] && !foot.isSwinging) landings.push(foot.point.z - z);
        was[k] = foot.isSwinging;
      });
    }
    expect(flying).toBe(0);
    expect(landings.length).toBeGreaterThan(2);
    // the first step off the top is shorter
    for (const ahead of landings.slice(1)) expect(ahead).toBeGreaterThan(0.3);
  });

  it.for(['ramps', 'heights', 'stairs'])('does not shake its shins walking over the %s', (id) => {
    const station = STATIONS.find((s) => s.id === id)!;
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
    let before: Vector3[][] = [];
    let shakes = 0;
    const last = [-99, -99];
    for (let i = 0; i < 9 / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1 });
      const poses = humanoid.pose();
      const hip = poses[at('pelvis')]!.start;
      const knees = ['Left', 'Right'].map((side) => poses[at(`shank${side}`)]!.start.clone().sub(hip));
      if (before.length === 2) {
        knees.forEach((knee, k) => {
          const was = before[1]![k]!.clone().sub(before[0]![k]!);
          const next = knee.clone().sub(before[1]![k]!);
          // there and back from one tick to the next, again within a few ticks: once is a foot setting down
          if (was.length() <= 0.008 || next.length() <= 0.008 || was.dot(next) >= -0.5 * was.length() * next.length()) return;
          if (i - last[k]! < 8) shakes++;
          last[k] = i;
        });
      }
      before = [...before.slice(-1), knees];
    }
    expect(shakes).toBeLessThan(6);
  });

  it('runs down the stairs on its legs, not leaping over them', () => {
    const station = STATIONS.find((s) => s.id === 'stairs')!;
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
    let flying = 0;
    for (let i = 0; i < 5 / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1, isSprinting: true });
      humanoid.pose();
      // flying is falling here: a stride in the air is not reported as airborne
      if (humanoid.position.z > 2.8 && humanoid.position.z < 9.8 && humanoid.isAirborne) flying++;
    }
    expect(flying * DT).toBeLessThan(0.1);
  });

  it('never turns a thigh further than a hip can, over the walls', () => {
    const station = STATIONS.find((s) => s.id === 'wall')!;
    const humanoid = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(station.x, 0, 0) });
    const pilot = createAutopilot(station.end);
    let highest = -1;
    let furthestBack = 1;
    for (let i = 0; i < 30 / DT; i++) {
      const step = pilot.update(DT, humanoid.position, 0.95, true);
      if (step.isDone) break;
      if (step.isCharging) humanoid.charge();
      if (step.isReleasing) humanoid.release();
      humanoid.update(DT, step.input);
      const poses = humanoid.pose();
      for (const side of ['Left', 'Right']) {
        const thigh = poses[at(`thigh${side}`)]!;
        const way = thigh.end.clone().sub(thigh.start).normalize();
        highest = Math.max(highest, way.y);
        // the course leads along z
        furthestBack = Math.min(furthestBack, way.z);
      }
    }
    // a knee comes up past the hip, but never near straight overhead or out behind
    expect(highest).toBeLessThan(0.6);
    expect(furthestBack).toBeGreaterThan(-0.6);
  });
});
