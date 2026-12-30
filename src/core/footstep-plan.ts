/**
 * Plans the next footholds of every foot: when each comes down, and where, from how the body moves and the rhythm of its
 * gait. A foothold lies where the whole foot has room. Stage 1 of `src/docs/FOOTSTEPS.md`: the feet do not follow it yet.
 */
import { Vector3 } from 'three';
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
}

export interface Motion {
  /** the ground under the body */
  position: Vector3;
  /** the way the body faces and how fast that turns, radians and per second */
  heading: number;
  turning: number;
  /** meters per second, the way it faces */
  speed: number;
  /** of the gait: cycles gone by and per second, and the share of one a foot swings */
  cycle: number;
  cadence: number;
  swingFraction: number;
}

export interface Footstep {
  foot: number;
  /** seconds from now until it comes down */
  time: number;
  point: Vector3;
  heading: number;
  /** whether the whole foot has level ground there */
  isSound: boolean;
}

/** footholds planned for each foot */
const COUNT = 3;
/** how much the ground under heel, ball and toe may differ, meters */
const LEVEL = 0.03;
/** how far a foothold is shifted to find room for the whole foot, and in what steps */
const SHIFT = 0.21;
const SHIFT_STEP = 0.03;
/** how far above and below the foothold before it ground is looked for */
const UP = 0.6;
const DOWN = 1;

export function planFootsteps(surface: Surface, feet: readonly PlanFoot[], motion: Motion): Footstep[] {
  const { position, heading, turning, speed, cycle, cadence, swingFraction } = motion;
  const from = new Vector3();
  const spot = new Vector3();
  const steps: Footstep[] = [];
  if (cadence <= 0) return steps;
  /** how long a foot stays down */
  const stance = (1 - swingFraction) / cadence;

  feet.forEach(({ phase, across, ahead, heel, toe }, foot) => {
    let height = position.y;
    const first = Math.ceil(cycle - phase - swingFraction);
    for (let k = 0; k < COUNT; k++) {
      const time = (first + k + phase + swingFraction - cycle) / cadence;
      // on an arc while it turns: the way half-way there stands for the whole of it
      const middle = heading + (turning * time) / 2;
      const way = heading + turning * time;
      const body = from.set(Math.sin(middle), 0, Math.cos(middle)).multiplyScalar(speed * time).add(position);
      const forward = new Vector3(Math.sin(way), 0, Math.cos(way));
      const aside = new Vector3(Math.cos(way), 0, -Math.sin(way));
      // half the stance ahead, so the body passes over it
      const wanted = body.clone().addScaledVector(aside, across).addScaledVector(forward, ahead + (speed * stance) / 2);

      const groundAt = (along: number): number | null =>
        surface.groundBelow(spot.copy(wanted).addScaledVector(forward, along).setY(height), UP, DOWN);
      /** the ground there if heel, ball and toe all rest on it */
      const roomAt = (shift: number): number | null => {
        const ball = groundAt(shift);
        if (ball === null) return null;
        const isLevel = [shift - heel, shift + toe].every((along) => {
          const end = groundAt(along);
          return end !== null && Math.abs(end - ball) <= LEVEL;
        });
        return isLevel ? ball : null;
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
      steps.push({ foot, time, point: wanted.addScaledVector(forward, shift).setY(height), heading: way, isSound });
    }
  });
  return steps.sort((a, b) => a.time - b.time);
}
