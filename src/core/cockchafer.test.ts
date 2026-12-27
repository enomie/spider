import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { COCKCHAFER } from '../shared/cockchafer';
import { GRAVITY } from '../shared/constants';
import { validateDefinition } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { createTestFloor } from '../world/test-floor';
import { createCreature, type Creature, type MoveInput } from './creature';
import { createWings } from './wings';

const DT = 1 / 120;
const { pumpTime = 0, caseTime = 0, unfoldTime, spinUpTime } = COCKCHAFER.wingbeat!;
const PREPARATION = pumpTime + caseTime + unfoldTime + spinUpTime;

beforeAll(async () => RAPIER.init());

const wingsAfter = (seconds: number) => {
  const wings = createWings(COCKCHAFER.wings!, COCKCHAFER.wingbeat!, COCKCHAFER.wingCases);
  for (let t = 0; t < seconds - DT / 2; t += DT) wings.update(DT, true);
  return wings;
};
/** how far the left case has swung from closed, radians */
const caseAngle = (wings: ReturnType<typeof createWings>): number => 2 * Math.acos(Math.min(1, Math.abs(wings.cases[0]!.orientation.w)));
const span = (wings: ReturnType<typeof createWings>): number => Math.max(...wings.wings[0]!.points.map((point) => point.x));

const stand = (): Creature => {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  return createCreature({ rapier: RAPIER, world, definition: COCKCHAFER });
};
const run = (creature: Creature, seconds: number, input: MoveInput = { x: 0, z: 0 }): void => {
  for (let t = 0; t < seconds; t += DT) creature.update(DT, input);
};
const takeOff = (): { bug: Creature; seconds: number } => {
  const bug = stand();
  let seconds = 0;
  for (; seconds < 6 && bug.mode === 'attached'; seconds += DT) {
    bug.charge();
    bug.update(DT);
  }
  return { bug, seconds };
};
const body = (creature: Creature): Vector3 => creature.pose.bodyNodes[0]!.clone();

describe('cockchafer', () => {
  it('is a valid preset with wing cases', () => {
    expect(validateDefinition(COCKCHAFER)).toEqual([]);
    expect(PRESETS).toContain(COCKCHAFER);
    expect(COCKCHAFER.wingCases).toHaveLength(1);
  });

  it('keeps its folded wings under the closed cases', () => {
    const [shell] = COCKCHAFER.wingCases!;
    for (const point of wingsAfter(0).wings[0]!.points) {
      expect(Math.abs(point.x)).toBeLessThan(shell!.size[0] * 1.05);
      expect(point.z).toBeGreaterThan(shell!.mount[2] - shell!.size[2] * 1.1);
      expect(point.y).toBeLessThan(shell!.mount[1] + shell!.size[1]);
    }
  });

  it('pumps, then opens the cases, then unfolds the wings', () => {
    expect(caseAngle(wingsAfter(pumpTime))).toBeLessThan(0.01);
    const opened = wingsAfter(pumpTime + caseTime);
    expect(caseAngle(opened)).toBeGreaterThan(0.5);
    expect(span(opened)).toBeLessThan(0.45);
    const unfolded = wingsAfter(pumpTime + caseTime + unfoldTime);
    expect(span(unfolded)).toBeGreaterThan(span(opened) * 2);
  });

  it('folds the wings away before it closes the cases', () => {
    const wings = wingsAfter(PREPARATION + 0.1);
    for (let t = 0; t < 3 && caseAngle(wings) > 0.5; t += DT) wings.update(DT, false);
    expect(span(wings)).toBeLessThan(0.45);
    for (let t = 0; t < 3; t += DT) wings.update(DT, false);
    expect(wings.preparation).toBe(0);
    expect(caseAngle(wings)).toBeLessThan(0.01);
  });

  it('pumps its rear while preparing, then takes off', () => {
    const bug = stand();
    const last = COCKCHAFER.body.length - 1;
    const gap = () => bug.pose.bodyNodes[last]!.distanceTo(bug.pose.bodyNodes[last - 1]!);
    const gaps: number[] = [];
    for (let t = 0; t < COCKCHAFER.movement.chargeTime + pumpTime; t += DT) {
      bug.charge();
      bug.update(DT);
      gaps.push(gap());
    }
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.02);
    const { seconds } = takeOff();
    expect(seconds).toBeGreaterThan(1.8);
    expect(seconds).toBeLessThan(4);
  });

  it('flies sluggishly and lands hard', () => {
    const { bug } = takeOff();
    run(bug, 1, { x: 0, y: 1, z: 0 });
    run(bug, 2);
    const at = body(bug);
    run(bug, 0.3, { x: 0, z: 1 });
    expect(body(bug).z - at.z).toBeLessThan(0.5);
    expect(body(bug).z - at.z).toBeGreaterThan(0.05);
    for (let t = 0; t < 10 && bug.mode === 'flying'; t += DT) bug.update(DT, { x: 0, y: -1, z: 0 });
    let lowest = Infinity;
    for (let t = 0; t < 0.6; t += DT) {
      bug.update(DT);
      lowest = Math.min(lowest, body(bug).y);
    }
    expect(bug.mode).toBe('attached');
    run(bug, 1);
    expect(body(bug).y - lowest).toBeGreaterThan(COCKCHAFER.stanceHeight * 0.1);
  });
});
