import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WOLF_SPIDER as SHIPPED_WOLF_SPIDER } from '../shared/presets';
import { createObstacleCourse, LANES } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { atModelSize } from '../shared/creature-scale';
import { createCreature, TICK } from './creature';

const WOLF_SPIDER = atModelSize(SHIPPED_WOLF_SPIDER);
/** seconds it takes at full speed to cover a way, so a slower preset is held to the same ground */
const secondsFor = (way: number): number => way / WOLF_SPIDER.movement.speed;

describe('climbing creature', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    createObstacleCourse(RAPIER, world);
    world.step();
  });

  /** holds "forward" at a share of top speed and records where the body went */
  const run = (lane: number, way: number, strength = 0.8) => {
    const seconds = secondsFor(way);
    const creature = createCreature({ rapier: RAPIER, world, definition: WOLF_SPIDER, position: new Vector3(lane, 0, 0) });
    const trail: { position: Vector3; up: Vector3 }[] = [];
    let clearance = Infinity;
    let slip = 0;
    for (let time = 0; time < seconds; time += TICK) {
      creature.update(TICK, { x: 0, z: strength });
      const position = creature.pose.bodyNodes[0]!.clone();
      trail.push({ position, up: new Vector3(0, 1, 0).applyQuaternion(creature.pose.orientation) });
      const nearest = world.projectPoint(position, true)!;
      clearance = Math.min(clearance, nearest.isInside ? -1 : position.distanceTo(new Vector3().copy(nearest.point)));
      for (const leg of creature.pose.legs) {
        if (!leg.isSwinging) slip = Math.max(slip, leg.points.at(-1)!.distanceTo(leg.foot));
      }
    }
    const some = (test: (p: Vector3, up: Vector3) => boolean) => trail.some((s) => test(s.position, s.up));
    return { trail, clearance, slip, some, end: trail.at(-1)!.position };
  };

  it('scrambles over logs, a step and rocks', () => {
    const { end, clearance, some } = run(LANES.logs, 30);
    expect(end.z).toBeGreaterThan(18);
    expect(some((p) => p.y > 0.8 && p.z > 9 && p.z < 11)).toBe(true);
    expect(clearance).toBeGreaterThan(0.1);
  });

  it('climbs the wall, walks under the ceiling and rounds its edge onto the top', () => {
    const { clearance, some } = run(LANES.ceiling, 30);
    expect(some((p, up) => up.z < -0.9 && p.y > 1.5)).toBe(true);
    expect(some((p, up) => up.y < -0.9 && p.y > 3)).toBe(true);
    expect(some((p, up) => up.y > 0.9 && p.y > 4.6)).toBe(true);
    expect(clearance).toBeGreaterThan(0.1);
  });

  it('gets across the gap', () => {
    const { end, clearance } = run(LANES.gap, 30);
    expect(end.z).toBeGreaterThan(14);
    expect(clearance).toBeGreaterThan(0.1);
  });

  it('goes up the pillar', () => {
    expect(run(LANES.pillar, 20).some((p) => p.y > 3)).toBe(true);
  });

  it('passes through the tunnel', () => {
    const { end, clearance } = run(LANES.tunnel, 20);
    expect(end.z).toBeGreaterThan(13);
    expect(clearance).toBeGreaterThan(0.1);
  });

  it('climbs the overhang', () => {
    const { some, clearance } = run(LANES.overhang, 20);
    expect(some((p, up) => up.y < -0.2 && p.y > 2)).toBe(true);
    expect(clearance).toBeGreaterThan(0.1);
  });

  it('climbs the stairs', () => {
    const { some, clearance } = run(LANES.stairs, 20);
    expect(some((p) => p.y > 2.1 && p.z > 10)).toBe(true);
    expect(clearance).toBeGreaterThan(0.1);
  });

  it.each(Object.entries(LANES))('never gets inside geometry at top speed (%s)', (_name, lane) => {
    expect(run(lane, 15, 1).clearance).toBeGreaterThan(0.1);
  });
});
