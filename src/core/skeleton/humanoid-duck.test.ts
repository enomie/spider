import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const DT = 1 / 60;
/** a low roof over the way, from and to, and its underside */
const ROOF = { from: 3, to: 5, underside: 1.4 };
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  const half = (ROOF.to - ROOF.from) / 2;
  world.createCollider(RAPIER.ColliderDesc.cuboid(2, 0.2, half).setTranslation(10, ROOF.underside + 0.2, ROOF.from + half));
  world.step();
});

const stand = (x = 0) => createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });
type Humanoid = ReturnType<typeof stand>;

/** moves on for `seconds`, ahead or standing, posing each tick; returns the last pose */
function go(humanoid: Humanoid, seconds: number, ahead: number) {
  let poses = humanoid.pose();
  for (let i = 0; i < seconds / DT; i++) {
    humanoid.update(DT, { x: 0, z: ahead });
    poses = humanoid.pose();
  }
  return { head: poses[at('skull')]!.end.y, hip: poses[at('thighLeft')]!.start.y };
}

describe('humanoid ducking', () => {
  it('goes down on bent legs, its feet where they are, and up again', () => {
    const humanoid = stand();
    const up = go(humanoid, 1, 0);
    const feet = humanoid.feet.map((foot) => foot.point.clone());
    humanoid.toggleDuck();
    const down = go(humanoid, 1.5, 0);
    expect(down.hip).toBeLessThan(up.hip - 0.3);
    expect(down.head).toBeLessThan(ROOF.underside - 0.05);
    for (const [i, foot] of humanoid.feet.entries()) expect(foot.point.distanceTo(feet[i]!)).toBeLessThan(0.1);
    humanoid.toggleDuck();
    expect(go(humanoid, 1.5, 0).head).toBeCloseTo(up.head, 1);
  });

  it('walks ducked, slower than upright', () => {
    const [upright, ducked] = [stand(), stand()];
    ducked.toggleDuck();
    go(upright, 3, 1);
    const low = go(ducked, 3, 1);
    expect(ducked.position.z).toBeGreaterThan(1);
    expect(ducked.position.z).toBeLessThan(upright.position.z * 0.75);
    expect(low.head).toBeLessThan(ROOF.underside - 0.05);
  });

  it('gets under a low roof only ducked, and does not rise into it', () => {
    const upright = stand(10);
    go(upright, 5, 1);
    expect(upright.position.z).toBeLessThan(ROOF.from);

    const humanoid = stand(10);
    humanoid.toggleDuck();
    for (let i = 0; i < 20 / DT && humanoid.position.z < (ROOF.from + ROOF.to) / 2; i++) humanoid.update(DT, { x: 0, z: 1 });
    expect(humanoid.position.z).toBeGreaterThan(ROOF.from);
    humanoid.toggleDuck();
    expect(go(humanoid, 2, 0).head).toBeLessThan(ROOF.underside);
    go(humanoid, 5, 1);
    expect(go(humanoid, 2, 0).head).toBeGreaterThan(1.6);
  });
});
