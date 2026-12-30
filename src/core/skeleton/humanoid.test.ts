import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createObstacleCourse } from '../../world/obstacle-course';
import { createTestFloor } from '../../world/test-floor';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton } from './skeleton';
import { createUpright } from './upright';

const segments = buildSkeleton(HUMANOID);
const at = (id: string) => segments.findIndex((s) => s.id === id);
/** the face of the only wall */
const FACE = 4;
const DT = 1 / 60;
let world: RAPIER.World;
beforeAll(async () => {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  createObstacleCourse(RAPIER, world, () => 0, [{ size: [3, 3, 0.5], position: [20, 1.5, FACE + 0.25] }]);
  world.step();
});
const stand = (x = 0) => createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position: new Vector3(x, 0, 0) });

/** walks ahead and records where hips, shoulders, hands and feet are */
function walk(seconds: number, x = 0) {
  const humanoid = stand(x);
  return Array.from({ length: seconds / DT }, () => {
    humanoid.update(DT, { x: 0, z: 1 });
    const poses = humanoid.pose();
    const of = (id: string) => poses[at(id)]!;
    return {
      z: humanoid.center.z,
      swinging: humanoid.feet.map((foot) => foot.isSwinging),
      hip: of('thighLeft').start.clone(),
      skull: of('skull').end.y,
      toes: ['Left', 'Right'].map((side) => of(`hindToes${side}`).start.clone()),
      heels: ['Left', 'Right'].map((side) => of(`metatarsus${side}`).start.clone()),
      hands: ['Left', 'Right'].map((side) => of(`metacarpus${side}`).start.clone().sub(of('thighLeft').start)),
      knees: ['Left', 'Right'].map((side) => {
        const [hip, knee, ankle] = [of(`thigh${side}`).start, of(`shank${side}`).start, of(`metatarsus${side}`).start];
        return knee.z - (hip.z + ankle.z) / 2;
      }),
    };
  });
}

describe('humanoid skeleton', () => {
  it('stands upright on its feet, the hands hanging beside the thighs', () => {
    const poses = stand().pose();
    const pose = (id: string) => poses[at(id)]!;
    const hip = pose('thighLeft').start;
    const shoulder = pose('upperArmLeft').start;
    // head over shoulders over hips over feet
    expect(pose('skull').end.y).toBeGreaterThan(shoulder.y + 0.2);
    expect(shoulder.y).toBeGreaterThan(hip.y + 0.4);
    expect(Math.abs(shoulder.z - hip.z)).toBeLessThan(0.08);
    expect(Math.abs(pose('metatarsusLeft').start.z - hip.z)).toBeLessThan(0.06);
    // the sole rests on the ground: ball of the foot, toes and the heel end of the metatarsus
    for (const id of ['hindToesLeft', 'hindTips1Left', 'hindThumbTipLeft']) {
      expect(pose(id).end.y, id).toBeGreaterThan(0);
      expect(pose(id).end.y, id).toBeLessThan(0.04);
    }
    const fingertip = pose('frontTips2Left').end;
    expect(fingertip.y).toBeGreaterThan(0.45);
    expect(fingertip.y).toBeLessThan(hip.y - 0.1);
    expect(pose('forearmLeft').end.x).toBeGreaterThan(hip.x + 0.05);
  });

  it('stays on the ground when posed and when the origin shifts', () => {
    const humanoid = stand();
    const straight = humanoid.pose()[at('skull')]!.end.y;
    const bent = humanoid.pose({ lowerBack: { bend: 40 }, chest: { bend: 30 } });
    expect(bent[at('skull')]!.end.y).toBeLessThan(straight - 0.05);
    expect(bent[at('hindToesLeft')]!.start.y).toBeLessThan(0.05);
    const before = humanoid.position.x;
    humanoid.shift(3, 0);
    expect(humanoid.position.x).toBeCloseTo(before - 3);
  });
});

describe('humanoid walking', () => {
  it('walks ahead on two feet, one always down, the planted one still', () => {
    const run = walk(6).slice(60);
    expect(run.at(-1)!.z - run[0]!.z).toBeGreaterThan(4);
    for (const [i, s] of run.entries()) {
      expect(s.swinging.every(Boolean)).toBe(false);
      expect(s.skull).toBeGreaterThan(1.5);
      for (const k of [0, 1]) {
        // knees ahead of the leg, never backwards
        expect(s.knees[k]).toBeGreaterThan(-0.01);
        expect(s.toes[k]!.y).toBeGreaterThan(0);
        const last = run[Math.max(0, i - 1)]!;
        // the ball of a planted foot does not slide; it lifts only where the foot rocks back onto its heel
        if (i > 0 && !s.swinging[k] && !last.swinging[k]) {
          expect(Math.hypot(s.toes[k]!.x - last.toes[k]!.x, s.toes[k]!.z - last.toes[k]!.z)).toBeLessThan(0.02);
        }
      }
    }
  });

  it('rolls from heel to toe', () => {
    const run = walk(6).slice(60);
    const planted = run.filter((s) => !s.swinging[0]).map((s) => s.toes[0]!.y - s.heels[0]!.y);
    // toes up as the heel strikes, heel up as the toes push off
    expect(Math.max(...planted)).toBeGreaterThan(-0.03);
    expect(Math.min(...planted)).toBeLessThan(-0.1);
  });

  it('swings each arm against the leg on its side, and bobs without sinking', () => {
    const run = walk(6).slice(90);
    const lead = run.map((s) => s.toes[0]!.z - s.toes[1]!.z);
    const arms = run.map((s) => s.hands[0]!.z - s.hands[1]!.z);
    expect(Math.max(...arms) - Math.min(...arms)).toBeGreaterThan(0.25);
    expect(lead.reduce((sum, v, i) => sum + v * arms[i]!, 0)).toBeLessThan(0);
    const hips = run.map((s) => s.hip.y);
    expect(Math.min(...hips)).toBeGreaterThan(0.78);
    expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(0.015);
    expect(Math.max(...hips) - Math.min(...hips)).toBeLessThan(0.12);
  });

  it.each([2, 2.2, 2.45, 2.7, 3.1])('comes to rest with its feet side by side, stopping after %f s', (seconds) => {
    const humanoid = stand();
    for (let i = 0; i < seconds / DT; i++) humanoid.update(DT, { x: 0, z: 1 });
    for (let i = 0; i < 3 / DT; i++) humanoid.update(DT, { x: 0, z: 0 });
    const [left, right] = humanoid.feet;
    expect(humanoid.feet.some((foot) => foot.isSwinging)).toBe(false);
    expect(Math.abs(left!.point.z - right!.point.z)).toBeLessThan(0.06);
  });

  it('lifts its swinging feet over the blades of a lawn', () => {
    const humanoid = stand();
    const swings: number[][] = [];
    const open: (number[] | undefined)[] = [];
    for (let i = 0; i < 6 / DT; i++) {
      humanoid.update(DT, { x: 0, z: 1 });
      const poses = humanoid.pose();
      ['Left', 'Right'].forEach((side, k) => {
        const toes = segments.findIndex((s) => s.id === `hindToes${side}`);
        // the sole under the ball of the foot
        const sole = poses[toes]!.start.y - segments[toes]!.definition.thickness[0];
        if (humanoid.feet[k]!.isSwinging) (open[k] ??= []).push(sole);
        else if (open[k]) {
          if (i > 2 / DT) swings.push(open[k]);
          open[k] = undefined;
        }
      });
    }
    // the middle half of each swing, where it passes the other foot
    const passing = swings.flatMap((s) => s.slice(Math.floor(s.length / 4), Math.ceil((3 * s.length) / 4)));
    expect(Math.min(...passing)).toBeGreaterThan(0.045);
  });

  it('turns toward where it is steered and stops before a wall', () => {
    const turning = stand();
    for (let i = 0; i < 3 / DT; i++) turning.update(DT, { x: 1, z: 0 });
    expect(turning.heading).toBeCloseTo(Math.PI / 2, 1);
    const run = walk(6, 20);
    expect(run.at(-1)!.z).toBeGreaterThan(FACE - 0.8);
    expect(run.at(-1)!.z).toBeLessThan(FACE - 0.2);
  });
});

