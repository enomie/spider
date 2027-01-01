/**
 * Picking a crate up, carrying it and putting it down: how deep the legs and the back go, where the hands are to be
 * and where the crate is. Each part ends when body, hands and crate have arrived; there is no timeline. The hips give
 * way so that body and load stay over the feet. Body space: x left, y up, z ahead, from the ground between the feet.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Crate } from '../../shared/crate';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';
import { WORLD_UP, wrapAngle } from '../math';

/** going down for it: radians the back bends over, and meters the hips sink besides */
const DOWN = { bend: 1.2, squat: 0.36 };
/** where the middle of the crate is carried, and where it is set down: meters above the ground and ahead */
const CARRIED = { up: 0.98, ahead: 0.36 };
const SET_DOWN = 0.5;
/** radians the back leans against a load, for each kilogram */
const LEAN = 0.006;
/** how fast back, hips, crate and hands go: radians, meters, meters and meters per second */
const BEND_RATE = 1.4;
const SQUAT_RATE = 0.45;
const LOAD_RATE = 0.7;
const HAND_RATE = 1.2;
const YAW_RATE = 2;
/** the hand on a side of the crate: out from the face, above the middle as a share of the height, fingers down */
const HOLD = { out: 0.025, above: 0.22, back: 0.03 };

export type CarryPhase = 'idle' | 'reach' | 'lift' | 'carry' | 'lower' | 'release';

export interface HandFrame {
  wrist: Vector3;
  turn: Quaternion;
}

/** the turn of a hand bone, along y with its palm toward z */
const handTurn = (fingers: Vector3, palm: Vector3): Quaternion => {
  const y = fingers.clone().normalize();
  const z = palm.clone().addScaledVector(y, -palm.dot(y)).normalize();
  const x = new Vector3().crossVectors(y, z);
  const trace = x.x + y.y + z.z;
  const turn = new Quaternion();
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return turn.set((y.z - z.y) * s, (z.x - x.z) * s, (x.y - y.x) * s, 0.25 / s);
  }
  if (x.x > y.y && x.x > z.z) {
    const s = 2 * Math.sqrt(1 + x.x - y.y - z.z);
    return turn.set(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s);
  }
  if (y.y > z.z) {
    const s = 2 * Math.sqrt(1 + y.y - x.x - z.z);
    return turn.set((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s);
  }
  const s = 2 * Math.sqrt(1 + z.z - x.x - y.y);
  return turn.set((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
};

/** the middle of all that weighs, of a pose */
export function centerOfMass(segments: readonly Segment[], posed: readonly SegmentPose[], out: Vector3) {
  let mass = 0;
  out.set(0, 0, 0);
  segments.forEach(({ definition: { mass: own } }, i) => {
    out.addScaledVector(posed[i]!.start, own / 2).addScaledVector(posed[i]!.end, own / 2);
    mass += own;
  });
  out.divideScalar(mass);
  return mass;
}

export function createCarry(segments: readonly Segment[]) {
  const lowerBack = segments.findIndex((segment) => segment.id === 'lowerBack');
  const skull = segments.findIndex((segment) => segment.id === 'skull');
  const onBack = new Set([lowerBack]);
  segments.forEach(({ parent }, i) => onBack.has(parent) && onBack.add(i));
  const onNeck = new Set([skull]);
  segments.forEach(({ parent }, i) => onNeck.has(parent) && onNeck.add(i));

  let phase: CarryPhase = 'idle';
  let crate: Crate | null = null;
  let isHeld = false;
  /** whether the reach is for picking up; else for putting down */
  let bend = 0;
  let squat = 0;
  let wantsDown = false;
  let hands: { right: HandFrame; left: HandFrame } | null = null;
  /** the crate while it is held, in body space */
  const local = new Vector3();
  let localYaw = 0;

  const toward = (from: number, to: number, most: number) => from + MathUtils.clamp(to - from, -most, most);
  const travel = (from: Vector3, to: Vector3, most: number): boolean => {
    const way = to.clone().sub(from);
    if (way.length() <= most) from.copy(to);
    else from.add(way.setLength(most));
    return from.equals(to);
  };
  const turned = (yaw: number) => new Quaternion().setFromAxisAngle(WORLD_UP, yaw);
  /** where a hand holds the crate, `side` 1 for the left one */
  const gripAt = (side: number): HandFrame => {
    const { size, position, yaw } = crate!;
    const wrist = new Vector3(side * (size[0] / 2 + HOLD.out), size[1] * HOLD.above, -HOLD.back).applyQuaternion(turned(yaw)).add(position);
    return { wrist, turn: turned(yaw).multiply(handTurn(new Vector3(-side * 0.25, -0.75, 0.6), new Vector3(-side, 0, 0))) };
  };
  const turnAt = (posed: SegmentPose[], root: number, among: ReadonlySet<number>, turn: Quaternion): void => {
    const pivot = posed[root]!.start.clone();
    for (const i of among) {
      const { start, end, orientation } = posed[i]!;
      const move = (point: Vector3) => point.clone().sub(pivot).applyQuaternion(turn).add(pivot);
      posed[i] = { start: move(start), end: move(end), orientation: turn.clone().multiply(orientation) };
    }
  };

  return {
    /** takes hold of `next`, which the body must be facing and close to */
    lift(next: Crate): void {
      if (phase !== 'idle') return;
      crate = next;
      wantsDown = false;
      phase = 'reach';
    },
    putDown(): void {
      if (phase === 'carry') phase = 'lower';
    },
    /** lets everything go at once; the crate stays where it is */
    drop(): void {
      phase = 'idle';
      isHeld = false;
      hands = null;
      crate = null;
      bend = squat = 0;
    },
    get phase() {
      return phase;
    },
    /** whether both hands have it */
    get isHeld() {
      return isHeld;
    },
    get crate() {
      return crate;
    },
    /** meters the hips are to sink */
    get squat() {
      return squat;
    },
    /**
     * Bends the back of `posed`, of a body facing `facing` over the ground spot `stand`, moves the crate and the hands
     * `seconds` on, and shifts the body back over its feet. `loose` are where the hands hang without a crate.
     */
    apply(posed: SegmentPose[], facing: number, stand: Vector3, loose: () => { right: HandFrame; left: HandFrame },
      ground: (spot: Vector3) => number | null, seconds: number): { right: HandFrame; left: HandFrame } | null {
      if (phase === 'idle' || !crate || lowerBack < 0) return null;
      const yaw = turned(facing);
      const back = yaw.clone().invert();
      const toWorld = (point: Vector3) => point.clone().applyQuaternion(yaw).add(stand);
      const upright = new Vector3();
      const mass = centerOfMass(segments, posed, upright);
      /** where the crate is set down, and its height there, in body space */
      const floor = new Vector3(0, 0, SET_DOWN);
      floor.y = (ground(toWorld(floor)) ?? stand.y) - stand.y + crate.size[1] / 2;
      if (isHeld) {
        // with the crate in its hands the body is as deep as the crate is low
        const depth = MathUtils.clamp((CARRIED.up - local.y) / (CARRIED.up - floor.y), 0, 1);
        bend = MathUtils.lerp(-LEAN * crate.mass, DOWN.bend, depth);
        squat = DOWN.squat * depth;
      } else {
        const isGoingDown = phase === 'reach';
        bend = toward(bend, isGoingDown ? DOWN.bend : 0, BEND_RATE * seconds);
        squat = toward(squat, isGoingDown ? DOWN.squat : 0, SQUAT_RATE * seconds);
      }
      const isDown = Math.abs(bend - DOWN.bend) < 1e-6 && Math.abs(squat - DOWN.squat) < 1e-6;
      // bending over is a turn about the side axis; the head looks on ahead
      const side = new Vector3(1, 0, 0).applyQuaternion(yaw);
      turnAt(posed, lowerBack, onBack, new Quaternion().setFromAxisAngle(side, bend));
      turnAt(posed, skull, onNeck, new Quaternion().setFromAxisAngle(side, -bend * 0.7));

      if (isHeld && phase !== 'release') {
        const goal = phase === 'lower' ? floor : new Vector3(0, CARRIED.up, CARRIED.ahead);
        const isThere = travel(local, goal, LOAD_RATE * seconds);
        localYaw = toward(localYaw, 0, YAW_RATE * seconds);
        crate.position.copy(toWorld(local));
        crate.yaw = facing + localYaw;
        if (phase === 'lift' && isThere) phase = 'carry';
        if (phase === 'lower' && isThere) {
          phase = 'release';
          isHeld = false;
          wantsDown = true;
        }
      }

      // body and load over the feet: the body gives back what bending and the load have moved forward
      const now = new Vector3();
      centerOfMass(segments, posed, now);
      if (isHeld) now.lerp(crate.position, crate.mass / (mass + crate.mass));
      const ahead = new Vector3(0, 0, 1).applyQuaternion(yaw);
      const shift = ahead.clone().multiplyScalar(-now.sub(upright).dot(ahead));
      posed.forEach(({ start, end, orientation }, i) => (posed[i] = { start: start.clone().add(shift), end: end.clone().add(shift), orientation }));

      const rest = loose();
      hands ??= { right: { wrist: rest.right.wrist.clone(), turn: rest.right.turn.clone() }, left: { wrist: rest.left.wrist.clone(), turn: rest.left.turn.clone() } };
      const goals = phase === 'release' ? rest : { right: gripAt(-1), left: gripAt(1) };
      let isThere = true;
      for (const hand of ['right', 'left'] as const) {
        // on the crate a hand goes with it
        if (isHeld) {
          hands[hand].wrist.copy(goals[hand].wrist);
          hands[hand].turn.copy(goals[hand].turn);
          continue;
        }
        isThere = travel(hands[hand].wrist, goals[hand].wrist, HAND_RATE * seconds) && isThere;
        hands[hand].turn.rotateTowards(goals[hand].turn, 4 * seconds);
      }
      if (phase === 'reach' && isDown && isThere) {
        isHeld = true;
        local.copy(crate.position).sub(stand).applyQuaternion(back);
        localYaw = wrapAngle(crate.yaw - facing);
        phase = 'lift';
      }
      if (phase === 'release' && wantsDown && bend === 0 && squat === 0) this.drop();
      return hands;
    },
  };
}
