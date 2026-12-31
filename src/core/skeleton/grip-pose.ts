/**
 * Holding standing: where the aim turns trunk and head, and where the hands are to be on what is held. The arms take
 * those hand frames as their grip source (`arm-pose.ts`). See `docs/HANDS_AND_WEAPONS.md`.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { GripFrame, Holdable } from '../../shared/holdable';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';
import { WORLD_UP, wrapAngle } from '../math';
import { computePose } from './skeleton';

/** what is held, and the point it is aimed at */
export interface Holding {
  holdable: Holdable;
  target: Vector3;
  /** brought up to the eye, rather than held ready */
  isAiming: boolean;
}

/** where what is held lies and how it is turned */
export interface HeldPlace {
  position: Vector3;
  turn: Quaternion;
}

/** furthest the aim goes from straight ahead standing, radians; further takes a step, which holding does not do yet */
export const AIM_RANGE = { yaw: 0.6, pitch: 0.55 };
/** share of the aim the trunk turns, the head taking the rest */
const TRUNK_SHARE = 0.5;
/** fastest trunk and head turn after the aim, radians per second */
const TURN_SPEED = 4;
/** fastest what is held goes from one way of carrying to another, meters per second */
const CARRY_SPEED = 1.2;
/** how fast the elbow sides move against the place, their length being one */
const ELBOW_PACE = 2.5;
const FORWARD = new Vector3(0, 0, 1);

/** the turn of a hand bone, which lies along y with its palm toward z, on a grip, in the space of what is held */
const gripTurn = ({ fingers, palm }: GripFrame): Quaternion => {
  const y = new Vector3(...fingers).normalize();
  const z = new Vector3(...palm).addScaledVector(y, -new Vector3(...palm).dot(y)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z));
};

/** where the wrist of the hand on `grip` is to be, what is held lying at `position` turned by `turn` */
export const gripFrame = (grip: GripFrame, position: Vector3, turn: Quaternion) => ({
  wrist: new Vector3(...grip.wrist).applyQuaternion(turn).add(position),
  turn: turn.clone().multiply(gripTurn(grip)),
});

/** where what is held lies, going by the hand on `grip` */
export const placeInHand = (grip: GripFrame, hand: SegmentPose): HeldPlace => {
  const turn = hand.orientation.clone().multiply(gripTurn(grip).invert());
  return { turn, position: hand.start.clone().sub(new Vector3(...grip.wrist).applyQuaternion(turn)) };
};

const toAngles = ({ x, y, z }: Vector3) => ({ yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) });
const toWay = ({ yaw, pitch }: { yaw: number; pitch: number }) =>
  new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

export function createGripPose(segments: readonly Segment[]) {
  const find = (id: string) => segments.findIndex((segment) => segment.id === id);
  const eye = find('eyeRight');
  const eyes = segments.flatMap((segment, i) => (segment.definition.name === 'eye' ? [i] : []));
  const skull = find('skull');
  const rest = computePose(segments, {}, new Vector3());
  /** which way the face looks, as the skull carries it: the eyes wander, the head does not follow each glance */
  const face = FORWARD.clone().applyQuaternion(rest[skull]?.orientation.clone().invert() ?? new Quaternion());
  const trunk = [find('lowerBack'), find('chest')];
  const neck = segments.flatMap((segment, i) => (segment.definition.part === 'neck' ? [i] : []));
  const below = new Map<number, number[]>();
  const hanging = (root: number): number[] => {
    let found = below.get(root);
    if (!found) {
      const all = new Set([root]);
      segments.forEach(({ parent }, i) => all.has(parent) && all.add(i));
      below.set(root, (found = [...all]));
    }
    return found;
  };
  /** turns the joint at the start of `root`: all that hangs on it goes round */
  const turnAt = (posed: SegmentPose[], root: number, turn: Quaternion): void => {
    const pivot = posed[root]!.start.clone();
    for (const i of hanging(root)) {
      const { start, end, orientation } = posed[i]!;
      const move = (point: Vector3) => point.clone().sub(pivot).applyQuaternion(turn).add(pivot);
      posed[i] = { start: move(start), end: move(end), orientation: turn.clone().multiply(orientation) };
    }
  };

  /** how far the trunk is turned, and which way the head looks, both in the space of the body */
  const turned = { yaw: 0, pitch: 0 };
  let look: Vector3 | null = null;
  /** where the rear sight is carried now, seen from the eye, and the side of each elbow */
  let carried: { at: Vector3; main: Vector3; support: Vector3 } | null = null;
  const travel = (from: Vector3, to: readonly [number, number, number], most: number): void => {
    const way = new Vector3(...to).sub(from);
    if (way.length() <= most) from.set(...to);
    else from.add(way.setLength(most));
  };

  const towards = (from: number, to: number, most: number) => from + MathUtils.clamp(to - from, -most, most);

  return {
    /**
     * Turns trunk and head of `posed`, of a body facing `facing`, `seconds` on toward the aim; with nothing held, back.
     * Where what is held is to lie, or null with nothing held.
     */
    apply(posed: SegmentPose[], holding: Holding | null, facing: Quaternion, seconds: number): HeldPlace | null {
      if (eye < 0 || (!holding && !look)) return null;
      const back = facing.clone().invert();
      const faceWay = () => face.clone().applyQuaternion(posed[skull]!.orientation).applyQuaternion(back);
      const unheld = faceWay();
      const most = TURN_SPEED * seconds;

      /** the way from the eye, where it is now, to the target, held to what a standing body turns */
      const aimNow = () => {
        const { yaw, pitch } = toAngles(holding!.target.clone().sub(posed[eye]!.start).applyQuaternion(back));
        return {
          yaw: MathUtils.clamp(wrapAngle(yaw), -AIM_RANGE.yaw, AIM_RANGE.yaw),
          pitch: MathUtils.clamp(pitch, -AIM_RANGE.pitch, AIM_RANGE.pitch),
        };
      };
      const aim = holding ? aimNow() : { yaw: 0, pitch: 0 };
      turned.yaw = towards(turned.yaw, aim.yaw * TRUNK_SHARE, most);
      turned.pitch = towards(turned.pitch, aim.pitch * TRUNK_SHARE, most);
      // half at the lower back, half at the chest; pitching up is a turn against x
      const side = new Vector3(1, 0, 0).applyQuaternion(facing);
      for (const bone of trunk) {
        const axis = side.clone().applyAxisAngle(WORLD_UP, turned.yaw);
        turnAt(posed, bone, new Quaternion().setFromAxisAngle(axis, -turned.pitch / trunk.length)
          .multiply(new Quaternion().setFromAxisAngle(WORLD_UP, turned.yaw / trunk.length)));
      }

      const wanted = holding ? toWay(aim) : unheld;
      look ??= faceWay();
      const angle = look.angleTo(wanted);
      if (angle <= most) look.copy(wanted);
      else look.applyQuaternion(new Quaternion().setFromUnitVectors(look, wanted).slerp(new Quaternion(), 1 - most / angle));
      // the head turns until the face looks that way, shared along neck and skull
      const joints = [...neck, skull];
      joints.forEach((joint, i) => {
        const turn = new Quaternion().setFromUnitVectors(faceWay().applyQuaternion(facing), look!.clone().applyQuaternion(facing));
        turnAt(posed, joint, new Quaternion().slerp(turn, 1 / (joints.length - i)));
      });
      // aiming, the eyes rest on the line, ahead in the head
      if (holding) {
        for (const i of eyes) {
          const { parent, definition } = segments[i]!;
          const turn = posed[parent]!.orientation.clone().multiply(rest[parent]!.orientation.clone().invert()).multiply(rest[i]!.orientation);
          const along = new Vector3(0, definition.length, 0).applyQuaternion(turn);
          posed[i] = { start: posed[i]!.start, end: along.add(posed[i]!.start), orientation: turn };
        }
      }
      if (!holding) {
        carried = null;
        if (look.angleTo(unheld) < 1e-3 && !turned.yaw && !turned.pitch) look = null;
        return null;
      }

      // trunk and head have moved the eye: arrived, the line runs from where the eye is now
      const isThere = look.angleTo(wanted) < 1e-6;
      const line = (isThere ? toWay(aimNow()) : look.clone()).applyQuaternion(facing);
      const level = new Vector3().crossVectors(WORLD_UP, line).normalize();
      const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(level, new Vector3().crossVectors(line, level), line));
      const { sight, carry } = holding.holdable;
      // place and elbows of the way it is carried travel; the arms follow them
      const style = holding.isAiming ? carry.aimed : carry.ready;
      carried ??= { at: new Vector3(...style.at), main: new Vector3(...style.elbows.main), support: new Vector3(...style.elbows.support) };
      const step = CARRY_SPEED * seconds;
      travel(carried.at, style.at, step);
      for (const hand of ['main', 'support'] as const) travel(carried[hand], style.elbows[hand], step * ELBOW_PACE);
      // in the space of the aim: x left, y up, z along it
      const position = carried.at.clone().sub(new Vector3(...sight.rear)).applyQuaternion(turn).add(posed[eye]!.start);
      return { position, turn };
    },
    /** the side of the elbow of a hand, in the world */
    elbowSide: (hand: 'main' | 'support', facing: Quaternion): Vector3 =>
      carried![hand].clone().applyQuaternion(facing).applyAxisAngle(WORLD_UP, turned.yaw),
  };
}
