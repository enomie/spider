import { Vector3, type Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { LAUNCHER, PISTOL, RIFLE } from '../../app/holdables';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { playRun } from '../../bench/motion-bench';
import { TICK } from '../../bench/test-bench';
import { AIM_RANGE, gripFrame } from './grip-pose';

/** meters a wrist may miss its grip, and radians the hand may be turned away from it */
const GRIP_ERROR = 0.01;
const TURN_ERROR = 0.1;
/** ticks for trunk and hands to arrive */
/** ticks per aim: the first also has to draw the weapon */
const SETTLE = 120;

/** upper arm and forearm of the humanoid, and the share of that a loose arm reaches at most */
const ARM = HUMANOID.segments.reduce((sum, { name, length }) => sum + (name === 'upperArm' || name === 'forearm' ? length : 0), 0);
const LOOSE = 0.85;

/** meters between the elbows of loose arms at least: held down, they all but touch before the chest */
const ELBOWS_OUT = 0.3;

const AIMS = [-1, 0, 1].flatMap((yaw) => [-1, 0, 1].map((pitch) => [yaw * AIM_RANGE.yaw, pitch * AIM_RANGE.pitch] as const));

const HELD = [['pistol', PISTOL], ['rifle', RIFLE], ['launcher', LAUNCHER]] as const;

describe.each(HELD)('the %s held standing', (_name, holdable) => {
  it.each([true, false])('keeps both hands on their grips over the aim range, aiming: %s', { timeout: 120_000 }, async (isAiming) => {
    let tick = 0;
    const seen: string[] = [];
    const worst = { grip: 0, turn: 0, sight: 0, reach: 0 };
    let narrowest = Infinity;
    let target = new Vector3();
    await playRun('humanoid', { seconds: AIMS.length * SETTLE * TICK, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (_poses, segments, i, walker) => {
      ids = segments.map((s) => s.id);
      tick = i;
      const [yaw, pitch] = AIMS[Math.min(AIMS.length - 1, Math.floor(i / SETTLE))]!;
      const way = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        .applyAxisAngle(new Vector3(0, 1, 0), walker.heading);
      target = walker.position.clone().setY(walker.position.y + 1.6).addScaledVector(way, 20);
      walker.hold!({ holdable, target, isAiming });
      if (i % SETTLE === SETTLE - 1 && walker.held) {
        const { position, turn } = walker.held;
        const poses = walker.pose();
        for (const [grip, hand] of [[holdable.grips.main, 'metacarpusRight'], [holdable.grips.support!, 'metacarpusLeft']] as const) {
          const wanted = gripFrame(grip, position, turn);
          const at = poses[ids.indexOf(hand)]!;
          worst.grip = Math.max(worst.grip, at.start.distanceTo(wanted.wrist));
          worst.turn = Math.max(worst.turn, at.orientation.angleTo(wanted.turn));
        }
        const reach = poses[ids.indexOf('metacarpusRight')]!.start.distanceTo(poses[ids.indexOf('upperArmRight')]!.start);
        worst.reach = Math.max(worst.reach, reach / ARM);
        narrowest = Math.min(narrowest, poses[ids.indexOf('forearmRight')]!.start.distanceTo(poses[ids.indexOf('forearmLeft')]!.start));
        const eye = poses[ids.indexOf('eyeRight')]!.start;
        const line = new Vector3(0, 0, 1).applyQuaternion(turn);
        worst.sight = Math.max(worst.sight, line.angleTo(target.clone().sub(eye)));
        seen.push(`${tick}`);
      }
    });
    expect(seen.length).toBe(AIMS.length);
    expect(worst.grip).toBeLessThan(GRIP_ERROR);
    expect(worst.turn).toBeLessThan(TURN_ERROR);
    // aimed, the gun is on the line of sight; ready, the arms are loose
    if (isAiming) expect(worst.sight).toBeLessThan(0.02);
    else if (holdable === PISTOL) {
      expect(worst.reach).toBeLessThan(LOOSE);
      expect(narrowest).toBeGreaterThan(ELBOWS_OUT);
    }
  });
});

/** radians an arm or head bone may turn in one tick while the aim rests */
const STILL = 0.05;

describe.each(HELD)('a resting aim of the %s', (_name, holdable) => {
  it.each([[0, 1.5], [0, 0], [6, 1.5], [0, 8]])('leaves arms and head calm, aimed and ready at %d, %d', { timeout: 120_000 }, async (x, y) => {
   for (const isAiming of [true, false]) {
    let before: Quaternion[] = [];
    let worst = 0;
    await playRun('humanoid', { seconds: 8, from: [0, 0], input: () => ({ x: 0, z: 0 }) }, (poses, segments, i, walker) => {
      walker.hold!({ holdable, target: new Vector3(x, y, 8), isAiming });
      const now = segments.flatMap((s, k) => (/^(upperArm|forearm|metacarpus|skull)/.test(s.id) ? [poses[k]!.orientation.clone()] : []));
      if (i > SETTLE * 2) now.forEach((turn, k) => (worst = Math.max(worst, turn.angleTo(before[k]!))));
      before = now;
    });
    expect(worst).toBeLessThan(STILL);
   }
  });
});

let ids: string[] = [];
