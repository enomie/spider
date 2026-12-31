/**
 * What is held is a mass in compliant arms: a damped spring along and across its aim, one in yaw and pitch. The body's
 * accelerations, turns of the aim and recoil push it; it swings back by itself. Space of the aim: x left, y up, z ahead.
 */
import { Vector3 } from 'three';

/** how stiffly the arms hold a kilogram, radians per second, and the damping against critical */
const STIFFNESS = 25;
const DAMPING = 0.65;
/** share of a turn of the aim what is held stays behind */
const LAG = 0.15;
/** breathing, radians, aimed; ready it is this many times as much */
const BREATH = { yaw: 0.0012, pitch: 0.002, rate: 1.7, ready: 3 };
/** the longest step the spring is integrated over, seconds */
const STEP = 1 / 120;

export interface SpringInput {
  mass: number;
  /** of the place it is held from, meters per second squared */
  push: Vector3;
  /** turn of the aim since the last step, radians */
  turnYaw: number;
  turnPitch: number;
  isAiming: boolean;
}

export function createWeaponSpring() {
  const offset = new Vector3();
  const speed = new Vector3();
  /** x yaw to the left, y pitch up */
  const angle = new Vector3();
  const spin = new Vector3();
  let time = 0;

  return {
    step(seconds: number, { mass, push, turnYaw, turnPitch, isAiming }: SpringInput) {
      // the arms stiffen with a load, though not as much as it weighs
      const omega = STIFFNESS / mass ** 0.25;
      angle.x -= turnYaw * LAG;
      angle.y -= turnPitch * LAG;
      for (let left = seconds; left > 1e-9; left -= STEP) {
        const dt = Math.min(STEP, left);
        speed.addScaledVector(offset, -omega * omega * dt).addScaledVector(speed, -2 * DAMPING * omega * dt).addScaledVector(push, -dt);
        offset.addScaledVector(speed, dt);
        spin.addScaledVector(angle, -omega * omega * dt).addScaledVector(spin, -2 * DAMPING * omega * dt);
        angle.addScaledVector(spin, dt);
      }
      time += seconds;
      const breath = isAiming ? 1 : BREATH.ready;
      return {
        offset,
        yaw: angle.x + Math.sin(time * BREATH.rate * 0.5) * BREATH.yaw * breath,
        pitch: angle.y + Math.sin(time * BREATH.rate) * BREATH.pitch * breath,
      };
    },
    /** one round: `back` meters per second against the muzzle, `up` radians per second lifting it */
    kick(back: number, up: number): void {
      speed.z -= back;
      spin.y += up;
    },
    reset(): void {
      for (const value of [offset, speed, angle, spin]) value.set(0, 0, 0);
      time = 0;
    },
  };
}
