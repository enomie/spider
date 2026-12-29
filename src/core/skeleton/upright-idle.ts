/**
 * What one does that only stands: it breathes, shifts its weight from foot to foot and looks around, at times that do
 * not repeat.
 */
import { MathUtils } from 'three';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import { scatter } from './back';
import type { JointAngles } from './skeleton';
import { dampShare } from '../math';

export function createIdle() {
  const idle = HUMANOID_MOTION.idle;
  let time = 0;
  /** how much of it shows, 0..1: comes slowly, goes quickly */
  let amount = 0;
  /** what it moves toward, where it is and, for the head, the eyes ahead of it */
  const weight = { next: idle.weight.first, goal: 0, at: 0, count: 0 };
  const gaze = { next: idle.look.first, turn: 0, nod: 0, headTurn: 0, headNod: 0, eyes: 0, count: 0 };

  const toward = (value: number, goal: number, rate: number, dt: number) => value + (goal - value) * dampShare(rate, dt);
  const pick = ([from, to]: readonly [number, number], n: number) => MathUtils.lerp(from, to, scatter(n));

  return {
    step(dt: number, isStill: boolean): void {
      time += dt;
      amount = toward(amount, isStill ? 1 : 0, isStill ? 0.8 : 6, dt);
      if (!isStill) return;
      if ((weight.next -= dt) <= 0) {
        const n = ++weight.count;
        weight.next = pick(idle.weight.every, n);
        // onto the other foot, now and then back to both
        weight.goal = n % 4 === 0 ? 0 : (n % 2 ? 1 : -1) * pick([0.6, 1], n + 17);
      }
      if ((gaze.next -= dt) <= 0) {
        const n = ++gaze.count;
        gaze.next = pick(idle.look.every, n + 31);
        gaze.turn = (n % 3 === 0 ? 0 : (n % 2 ? 1 : -1)) * pick([0.45, 1], n + 53) * idle.look.turn;
        gaze.nod = pick([-1, 1], n + 71) * idle.look.nod;
      }
      weight.at = toward(weight.at, weight.goal, idle.weight.rate, dt);
      gaze.eyes = toward(gaze.eyes, gaze.turn, idle.look.eyeRate, dt);
      gaze.headTurn = toward(gaze.headTurn, gaze.turn, idle.look.headRate, dt);
      gaze.headNod = toward(gaze.headNod, gaze.nod, idle.look.headRate, dt);
    },
    /** the pelvis over one foot: meters to the left and degrees it drops on the other side, and the joints */
    read(motion: number): { sway: number; roll: number; angles: Record<string, NonNullable<JointAngles[string]>> } {
      const share = amount * motion;
      const breath = Math.sin((time / idle.breath.period) * Math.PI * 2) * share;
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
