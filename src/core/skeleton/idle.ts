/**
 * What one does that only stands: it breathes, shifts its weight from foot to foot, looks around and moves its tail, at
 * times that do not repeat.
 */
import { MathUtils, Vector3 } from 'three';
import type { BackSettings, IdleSettings } from '../../shared/skeleton/animal-motion';
import type { JointAngles } from './skeleton';
import { computeIdleWave } from '../idle-wave';
import { dampShare, signedAngle } from '../math';
import { RADIANS } from './locomotion-axes';

export interface Glance {
  turn: number;
  nod: number;
}

/** how far each tail segment lags behind the one before, turns */
const TAIL_LAG = 0.45 / (Math.PI * 2);

/** how fast idling comes and goes, per second */
const COMES = 0.8;
const GOES = 6;

const forward = new Vector3();
const toward = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * Where the head of one at `from` facing `heading` has to turn to see `point`, degrees, positive to the left and down;
 * null if the point is too far behind it to look at.
 */
export function glanceAt(point: Vector3 | null, from: Readonly<Vector3>, heading: number, look: IdleSettings['look']): Glance | null {
  if (!point) return null;
  toward.subVectors(point, from);
  const level = Math.hypot(toward.x, toward.z);
  const down = -Math.atan2(toward.y, level) / RADIANS;
  forward.set(Math.sin(heading), 0, Math.cos(heading));
  const turn = signedAngle(forward, toward.setY(0), UP) / RADIANS;
  if (level < 1e-3 || Math.abs(turn) > 2 * look.turn) return null;
  return { turn: MathUtils.clamp(turn, -look.turn, look.turn), nod: MathUtils.clamp(down, -look.nod, look.nod) };
}

/** a fixed scatter 0..1 for each whole number: irregular, yet the same every run */
const scatter = (n: number) => Math.abs(Math.sin(n * 91.7) * 43758.5) % 1;

/** the tail of a standing animal `time` seconds on: a slow wave, and now and then a flick of the tip */
export function computeIdleTail({ idle }: BackSettings, tailCount: number, time: number, amount: number) {
  const { sway, period, twitch, every, lasts, flicks } = idle;
  const slot = Math.floor(time / every);
  const since = time - slot * every - scatter(slot) * (every - lasts);
  const flick = since > 0 && since < lasts ? Math.sin((Math.PI * since) / lasts) * Math.sin(Math.PI * 2 * flicks * since) : 0;
  const angles: Record<string, { side: number }> = {};
  for (let i = 1; i <= tailCount; i++) {
    const tipward = Math.max(0, i - tailCount + 3) / 3;
    angles[`tail${i}`] = { side: amount * (sway * computeIdleWave(time, period, i * TAIL_LAG) + twitch * flick * tipward) };
  }
  return angles;
}

export function createIdle(idle: IdleSettings) {
  let time = 0;
  /** how much of it shows, 0..1: comes slowly, goes quickly */
  let amount = 0;
  /** what it moves toward, where it is and, for the head, the eyes ahead of it */
  const weight = { next: idle.weight.first, goal: 0, at: 0, count: 0 };
  const gaze = { next: idle.look.first, turn: 0, nod: 0, headTurn: 0, headNod: 0, eyes: 0, count: 0 };

  const ease = (value: number, goal: number, rate: number, dt: number) => value + (goal - value) * dampShare(rate, dt);
  const pick = ([from, to]: readonly [number, number], n: number) => MathUtils.lerp(from, to, scatter(n));

  const shiftWeight = (dt: number): void => {
    if ((weight.next -= dt) <= 0) {
      const n = ++weight.count;
      weight.next = pick(idle.weight.every, n);
      // onto the other foot, now and then back to both
      weight.goal = n % 4 === 0 ? 0 : (n % 2 ? 1 : -1) * pick([0.6, 1], n + 17);
    }
    weight.at = ease(weight.at, weight.goal, idle.weight.rate, dt);
  };

  /** the eyes go first, the head follows; something to look at comes before looking around */
  const lookAround = (dt: number, glance: Glance | null): void => {
    if ((gaze.next -= dt) <= 0) {
      const n = ++gaze.count;
      gaze.next = pick(idle.look.every, n + 31);
      gaze.turn = (n % 3 === 0 ? 0 : (n % 2 ? 1 : -1)) * pick([0.45, 1], n + 53) * idle.look.turn;
      gaze.nod = pick([-1, 1], n + 71) * idle.look.nod;
    }
    if (glance) ({ turn: gaze.turn, nod: gaze.nod } = glance);
    gaze.eyes = ease(gaze.eyes, gaze.turn, idle.look.eyeRate, dt);
    gaze.headTurn = ease(gaze.headTurn, gaze.turn, idle.look.headRate, dt);
    gaze.headNod = ease(gaze.headNod, gaze.nod, idle.look.headRate, dt);
  };

  return {
    step(dt: number, isStill: boolean, glance: Glance | null = null): void {
      time += dt;
      amount = ease(amount, isStill ? 1 : 0, isStill ? COMES : GOES, dt);
      if (!isStill) return;
      shiftWeight(dt);
      lookAround(dt, glance);
    },
    /** the pelvis over one foot: meters to the left and degrees it drops on the other side, and the joints */
    read(motion: number): { sway: number; roll: number; angles: Record<string, NonNullable<JointAngles[string]>> } {
      const share = amount * motion;
      const breath = computeIdleWave(time, idle.breath.period) * share;
      const lean = weight.at * share;
      const turn = gaze.headTurn * share;
      const nod = gaze.headNod * share;
      const ahead = MathUtils.clamp((gaze.eyes - gaze.headTurn) * share, -idle.look.eyes, idle.look.eyes);
      const neck = { twist: turn * 0.3, bend: nod * 0.3 };
      return {
        sway: lean * idle.weight.sway,
        roll: lean * idle.weight.roll,
        angles: {
          chest: { bend: -breath * idle.breath.chest, side: -lean * idle.weight.roll * 0.6 },
          lowerBack: { side: -lean * idle.weight.roll * 0.4 },
          upperArmLeft: { side: breath * idle.breath.arms },
          upperArmRight: { side: breath * idle.breath.arms },
          neck1: neck,
          neck2: neck,
          skull: { twist: turn * 0.4, bend: nod * 0.4 },
          // their own side axis turns to the right
          eyeLeft: { side: -ahead },
          eyeRight: { side: ahead },
        },
      };
    },
  };
}
