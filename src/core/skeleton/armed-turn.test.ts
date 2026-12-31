import { MathUtils, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PISTOL } from '../../app/holdables';
import { playRun } from '../../bench/motion-bench';
import { TICK } from '../../bench/test-bench';
import { wrapAngle } from '../math';

/** seconds standing before the view swings, and after it at most until the aim is on the target and the body faces it */
const BEFORE = 2;
const ON_TARGET = 0.9;
const FACED = 1.2;
/** radians off the target the aim may stay, and the body off the view */
const AIM_ERROR = 0.05;
const BODY_ERROR = 0.15;
/** meters a paw may move in one tick while it stands */
const SLIDE = 0.01;
/** radians the body's turn may change from one tick to the next while the view turns evenly, and meters for what is held */
const HEADING_JERK = 0.01;
const PLACE_JERK = 0.006;

describe('turning on the spot, armed', () => {
  it.each([90, 180, -135])('follows the view round %d degrees with real steps', { timeout: 120_000 }, async (degrees) => {
    const yaw = (degrees * Math.PI) / 180;
    let onTarget = Infinity;
    let faced = Infinity;
    let slide = 0;
    let steps = 0;
    /** meters the right foot is to the right of the left one, at the least */
    let apart = Infinity;
    const last: { point: Vector3; isSwinging: boolean }[] = [];
    const input = (time: number) => ({
      x: 0, z: 0, isFacingView: true, isArmed: true,
      facing: time < BEFORE ? { x: 0, z: 1 } : { x: Math.sin(yaw), z: Math.cos(yaw) },
    });
    await playRun('humanoid', { seconds: BEFORE + 3, from: [0, 0], input }, (poses, segments, tick, walker) => {
      const since = tick * TICK - BEFORE;
      const foot = (id: string) => poses[segments.findIndex((segment) => segment.id === id)]!.start;
      const right = new Vector3(-Math.cos(walker.heading), 0, Math.sin(walker.heading));
      if (since >= 0) apart = Math.min(apart, foot('hindToesRight').clone().sub(foot('hindToesLeft')).dot(right));
      const way = since < 0 ? new Vector3(0, 0, 1) : new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const target = walker.position.clone().setY(1.55).addScaledVector(way, 10);
      walker.hold!({ holdable: PISTOL, target, isAiming: true });
      walker.paws!.forEach((paw, k) => {
        const before = last[k];
        if (since >= 0 && !paw.isSwinging && !before.isSwinging) slide = Math.max(slide, paw.point.distanceTo(before.point));
        if (since >= 0 && paw.isSwinging && !before.isSwinging) steps++;
        last[k] = { point: paw.point.clone(), isSwinging: paw.isSwinging };
      });
      if (since < 0 || !walker.held) return;
      const line = new Vector3(0, 0, 1).applyQuaternion(walker.held.turn);
      if (line.angleTo(target.clone().sub(walker.held.position)) > AIM_ERROR) onTarget = Infinity;
      else onTarget = Math.min(onTarget, since);
      if (Math.abs(Math.atan2(Math.sin(yaw - walker.heading), Math.cos(yaw - walker.heading))) > BODY_ERROR) faced = Infinity;
      else faced = Math.min(faced, since);
    });
    expect(onTarget).toBeLessThan(ON_TARGET);
    expect(faced).toBeLessThan(FACED);
    expect(steps).toBeGreaterThan(1);
    expect(slide).toBeLessThan(SLIDE);
    expect(apart).toBeGreaterThan(0);
  });

  it.each([20, 60, 150])('turns evenly with a view turning %d degrees a second', { timeout: 120_000 }, async (rate) => {
    const yawAt = (time: number) => Math.max(0, time - BEFORE) * MathUtils.degToRad(rate);
    const seen: { heading: number; place: Vector3 }[] = [];
    let heading = 0;
    let place = 0;
    const input = (time: number) => ({ x: 0, z: 0, isFacingView: true, isArmed: true, facing: { x: Math.sin(yawAt(time)), z: Math.cos(yawAt(time)) } });
    await playRun('humanoid', { seconds: BEFORE + 4, from: [0, 0], input }, (_poses, _segments, tick, walker) => {
      const yaw = yawAt(tick * TICK);
      walker.hold!({ holdable: PISTOL, target: new Vector3(Math.sin(yaw) * 20, 1.5, Math.cos(yaw) * 20), isAiming: true });
      // once under way
      if (tick * TICK < BEFORE + 1 || !walker.held) return;
      const at = walker.held.position.clone().sub(walker.position).applyAxisAngle(new Vector3(0, 1, 0), -yaw);
      seen.push({ heading: walker.heading - yaw, place: at });
      if (seen.length < 3) return;
      const [a, b, c] = seen.slice(-3);
      heading = Math.max(heading, Math.abs(wrapAngle(c!.heading - 2 * b!.heading + a!.heading)));
      place = Math.max(place, c!.place.clone().addScaledVector(b!.place, -2).add(a!.place).length());
    });
    expect(heading).toBeLessThan(HEADING_JERK);
    expect(place).toBeLessThan(PLACE_JERK);
  });
});
