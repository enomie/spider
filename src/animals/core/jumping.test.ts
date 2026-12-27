import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TIGER } from '../shared/tiger';
import { createLocomotion, type GroundProbe } from './locomotion';
import { buildSkeleton } from './skeleton';

const DT = 1 / 60;
const STILL = { x: 0, z: 0 };
const AHEAD = { x: 0, z: 1 };
const segments = buildSkeleton(TIGER);
const level: GroundProbe = () => 0;

/** charges fully, jumps and follows until well after the landing */
function jumpTo(target: Vector3, probe = level, before = 0) {
  const tiger = createLocomotion(TIGER, segments, probe);
  for (let tick = 0; tick < before / DT; tick++) tiger.update(DT, AHEAD);
  const aim = target.clone().add(new Vector3(0, 0, tiger.position.z));
  tiger.charge();
  for (let tick = 0; tick < 1 / DT; tick++) tiger.update(DT, before ? AHEAD : STILL);
  if (before) aim.z = target.z + tiger.position.z;
  const isJumping = tiger.release(aim);
  let airborne = 0;
  let dip = 0;
  let slip = 0;
  let leap = 0;
  let last = tiger.pose();
  const planted = new Map<string, Vector3>();
  for (let tick = 0; tick < 3 / DT; tick++) {
    tiger.update(DT, STILL);
    const poses = tiger.pose();
    if (tiger.isAirborne) airborne += DT;
    dip = Math.max(dip, tiger.dip);
    poses.forEach((pose, i) => (leap = Math.max(leap, pose.start.distanceTo(last[i]!.start))));
    last = poses;
    for (const paw of tiger.paws) {
      const toe = poses[paw.chain.toes]!.start;
      if (tiger.isAirborne || paw.isSwinging) planted.delete(paw.name);
      else if (planted.has(paw.name)) slip = Math.max(slip, toe.distanceTo(planted.get(paw.name)!));
      else planted.set(paw.name, toe.clone());
    }
  }
  const middle = tiger.paws.reduce((sum, p) => sum.add(p.point), new Vector3()).divideScalar(4);
  return { tiger, aim, isJumping, airborne, dip, slip, leap, middle };
}

describe('tiger jumping', () => {
  it('lands where it aimed, its paws holding there', () => {
    const { isJumping, airborne, middle, aim, slip, leap } = jumpTo(new Vector3(0, 0, 4));
    expect(isJumping).toBe(true);
    expect(airborne).toBeGreaterThan(0.4);
    expect(Math.hypot(middle.x - aim.x, middle.z - aim.z)).toBeLessThan(0.3);
    expect(slip).toBeLessThan(0.06);
    // no part of it jumps from one tick to the next
    expect(leap).toBeLessThan(0.3);
  });

  it('crouches with all four paws still', () => {
    const tiger = createLocomotion(TIGER, segments, level);
    for (let tick = 0; tick < 1 / DT; tick++) tiger.update(DT, STILL);
    tiger.charge();
    let miss = 0;
    let leap = 0;
    let last = tiger.pose();
    for (let tick = 0; tick < 1.5 / DT; tick++) {
      tiger.update(DT, STILL);
      const poses = tiger.pose();
      for (const paw of tiger.paws) miss = Math.max(miss, poses[paw.chain.toes]!.start.distanceTo(paw.point));
      poses.forEach((pose, i) => (leap = Math.max(leap, pose.end.distanceTo(last[i]!.end))));
      last = poses;
    }
    expect(miss).toBeLessThan(0.02);
    expect(leap).toBeLessThan(0.03);
  });

  it('turns toward an aim at its side', () => {
    const { isJumping, tiger } = jumpTo(new Vector3(3, 0, 1));
    expect(isJumping).toBe(true);
    expect(tiger.heading).toBeGreaterThan(0.8);
  });

  it('jumps up and takes the landing deeper after a longer fall', () => {
    const ledge: GroundProbe = (_, z) => (z > 2 ? 1 : 0);
    const up = jumpTo(new Vector3(0, 1, 4), ledge);
    expect(up.isJumping).toBe(true);
    expect(up.tiger.position.y).toBeGreaterThan(1.3);
    const pit: GroundProbe = (_, z) => (z > 2 ? -1.5 : 0);
    const down = jumpTo(new Vector3(0, -1.5, 4), pit);
    expect(down.dip).toBeGreaterThan(up.dip + 0.05);
  });

  it('jumps out of a walk', () => {
    const { isJumping, middle, aim } = jumpTo(new Vector3(0, 0, 4), level, 3);
    expect(isJumping).toBe(true);
    expect(Math.abs(middle.z - aim.z)).toBeLessThan(0.4);
  });

  it('jumps as far as it can toward what it cannot reach', () => {
    const far = jumpTo(new Vector3(0, 0, 20));
    expect(far.isJumping).toBe(true);
    expect(far.middle.z).toBeGreaterThan(5);
    expect(far.tiger.canJump(new Vector3(0, 0, far.tiger.position.z + 20))).toBe(false);
  });

  it.each([null, new Vector3(0, 0, 5)])('jumps after a short tap, aimed at %o', (aim) => {
    const tiger = createLocomotion(TIGER, segments, level);
    tiger.charge();
    tiger.update(DT, STILL);
    expect(tiger.release(aim)).toBe(true);
    for (let tick = 0; tick < 2 / DT; tick++) tiger.update(DT, STILL);
    expect(tiger.position.z).toBeGreaterThan(2);
  });

  it('gallops on after landing while the way is held', () => {
    const tiger = createLocomotion(TIGER, segments, level);
    const run = { ...AHEAD, isSprinting: true };
    for (let tick = 0; tick < 3 / DT; tick++) tiger.update(DT, run);
    tiger.charge();
    tiger.update(DT, run);
    tiger.release(new Vector3(0, 0, tiger.position.z + 5));
    while (tiger.isAirborne) tiger.update(DT, run);
    expect(tiger.speed).toBeGreaterThan(3);
    let miss = 0;
    for (let tick = 0; tick < 2 / DT; tick++) {
      tiger.update(DT, run);
      const poses = tiger.pose();
      if (tick > 0.5 / DT) {
        for (const paw of tiger.paws) if (!paw.isSwinging) miss = Math.max(miss, poses[paw.chain.toes]!.start.distanceTo(paw.point));
      }
    }
    expect(miss).toBeLessThan(0.12);
  });

  it('keeps its paws under it when it gathers itself on the move', () => {
    const tiger = createLocomotion(TIGER, segments, level);
    for (let tick = 0; tick < 2 / DT; tick++) tiger.update(DT, AHEAD);
    tiger.charge();
    let miss = 0;
    for (let tick = 0; tick < 2 / DT; tick++) {
      tiger.update(DT, AHEAD);
      const poses = tiger.pose();
      for (const paw of tiger.paws) miss = Math.max(miss, poses[paw.chain.toes]!.start.distanceTo(paw.point));
    }
    expect(miss).toBeLessThan(0.05);
  });
});
