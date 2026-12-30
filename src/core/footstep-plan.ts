/**
 * Plans the next footholds of every foot: when each comes down, and where, from how the body moves and the rhythm of its
 * gait. A foothold lies where the whole foot has room. See `src/docs/FOOTSTEPS.md`.
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from './surface';

export interface PlanFoot {
  /** phase of the gait cycle at which it lifts */
  phase: number;
  /** where it belongs under the body, to the left and ahead */
  across: number;
  ahead: number;
  /** how far it reaches back and forward of its foothold */
  heel: number;
  toe: number;
  /** most a foothold lies ahead of its place under the body */
  most: number;
}

export interface Motion {
  /** the ground under the body */
  position: Vector3;
  /** the way the body faces and how fast that turns, radians and per second */
  heading: number;
  turning: number;
  /** the angle still to turn until it faces where it is steered */
  turnLeft: number;
  /** meters per second, the way it faces, the speed it makes for and how fast it gets there */
  speed: number;
  goal: number;
  acceleration: number;
  /** of the gait: cycles gone by and per second, and the share of one a foot swings */
  cycle: number;
  cadence: number;
  swingFraction: number;
  /** seconds of travel a foothold is set ahead for: half of them */
  stance: number;
  /** by how much of its lead a step up or down is shortened: walking; running one takes it in its stride */
  shorten: number;
}

export interface Footstep {
  foot: number;
  /** seconds from now until it comes down */
  time: number;
  point: Vector3;
  heading: number;
  /** whether the whole foot has level ground there */
  isSound: boolean;
  /** whether it is a level tread, not a slope */
  isLevel: boolean;
}

/** footholds planned for each foot */
const COUNT = 3;
/** how much the ground under heel, ball and toe may differ, meters */
const LEVEL = 0.03;
/** a step this far up or down is shortened the most, meters */
const HIGH_STEP = 0.2;
/** less than this is a slope or a curb, and walked as it comes */
const SLOPE_STEP = 0.15;
/** the steepest slope a foot is planned onto, rise over run */
const STEEPEST = 0.6;
/** how far a foothold is shifted to find room for the whole foot, and in what steps */
const SHIFT = 0.21;
const SHIFT_STEP = 0.03;
/** how far above and below the foothold before it ground is looked for */
const UP = 0.6;
const DOWN = 1;

export function planFootsteps(surface: Surface, feet: readonly PlanFoot[], motion: Motion): Footstep[] {
  const { position, heading, turning, turnLeft, speed, goal, acceleration, cycle, cadence, swingFraction, stance, shorten } = motion;
  const from = new Vector3();
  const spot = new Vector3();
  const steps: Footstep[] = [];
  if (cadence <= 0) return steps;

  /** how fast it will be going in `time`, and how far it will have come */
  const speedAt = (time: number): number => speed + Math.sign(goal - speed) * Math.min(Math.abs(goal - speed), acceleration * time);
  const gone = (time: number): number => {
    const reached = acceleration > 0 ? Math.min(time, Math.abs(goal - speed) / acceleration) : 0;
    return ((speed + speedAt(reached)) / 2) * reached + goal * (time - reached);
  };

  /** how far it will have turned in `time`: no further than where it is steered */
  const turnedBy = (time: number): number => Math.sign(turning) * Math.min(Math.abs(turning) * time, Math.abs(turnLeft));

  feet.forEach(({ phase, across, ahead, heel, toe, most }, foot) => {
    let height = position.y;
    const first = Math.ceil(cycle - phase - swingFraction);
    for (let k = 0; k < COUNT; k++) {
      const time = (first + k + phase + swingFraction - cycle) / cadence;
      // on an arc while it turns: the way half-way there stands for the whole of it
      const middle = heading + turnedBy(time) / 2;
      const way = heading + turnedBy(time);
      const body = from.set(Math.sin(middle), 0, Math.cos(middle)).multiplyScalar(gone(time)).add(position);
      const forward = new Vector3(Math.sin(way), 0, Math.cos(way));
      const aside = new Vector3(Math.cos(way), 0, -Math.sin(way));
      // half the stance ahead, so the body passes over it
      const lead = Math.min(most, (speedAt(time) * stance) / 2);
      const wanted = body.clone().addScaledVector(aside, across).addScaledVector(forward, ahead + lead);
      // up or down one steps shorter rather than into a lunge or the splits
      const under = surface.groundBelow(spot.copy(wanted).setY(height), UP, DOWN);
      if (under !== null) wanted.addScaledVector(forward, -lead * shorten * MathUtils.clamp((Math.abs(under - height) - SLOPE_STEP) / HIGH_STEP, 0, 1));

      const groundAt = (along: number): number | null =>
        surface.groundBelow(spot.copy(wanted).addScaledVector(forward, along).setY(height), UP, DOWN);
      let isTread = false;
      /** the ground there if heel, ball and toe all rest on it */
      const roomAt = (shift: number): number | null => {
        const ball = groundAt(shift);
        if (ball === null) return null;
        const back = groundAt(shift - heel);
        const front = groundAt(shift + toe);
        if (back === null || front === null) return null;
        // on a slope the ends lie on one line with the ball; over an edge they do not
        const slope = (front - back) / (heel + toe);
        isTread = Math.abs(front - back) <= LEVEL;
        const isEven = Math.abs(slope) <= STEEPEST && Math.abs(back - ball + slope * heel) <= LEVEL && Math.abs(front - ball - slope * toe) <= LEVEL;
        return isEven ? ball : null;
      };

      let shift = 0;
      let ground = roomAt(0);
      for (let by = SHIFT_STEP; ground === null && by <= SHIFT + 1e-6; by += SHIFT_STEP) {
        for (const toward of [by, -by]) {
          ground = roomAt(toward);
          if (ground === null) continue;
          shift = toward;
          break;
        }
      }
      const isSound = ground !== null;
      height = ground ?? groundAt(0) ?? height;
      steps.push({ foot, time, point: wanted.addScaledVector(forward, shift).setY(height), heading: way, isSound, isLevel: isSound && isTread });
    }
  });
  return steps.sort((a, b) => a.time - b.time);
}
