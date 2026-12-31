/**
 * Holding standing: where the aim turns trunk and head, and where the hands are to be on what is held. The arms take
 * those hand frames as their grip source (`arm-pose.ts`). See `docs/HANDS_AND_WEAPONS.md`.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { GripFrame, Holdable } from '../../shared/holdable';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';
import { WORLD_UP, wrapAngle } from '../math';
import { createReload, type HandSpot } from './reload';
import { computePose } from './skeleton';
import { createWeaponSpring } from './weapon-spring';

/** what is held, and the point it is aimed at */
export interface Holding {
  holdable: Holdable;
  target: Vector3;
  /** brought up to the eye, rather than held ready */
  isAiming: boolean;
  /** rounds fired so far: each new one kicks */
  shots?: number;
  /** the magazine is to be changed */
  isReloading?: boolean;
}

/** where what is held lies and how it is turned */
export interface HeldPlace {
  position: Vector3;
  turn: Quaternion;
  /** magazines put in so far */
  reloads?: number;
  /** where the magazine is while it is in the hand */
  magazine?: Vector3 | null;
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
/** where the body takes what rests on it, from the right shoulder: x left, y up, z ahead, meters */
const BODY_ANCHORS = { shoulderPocket: [0.085, 0.01, 0.07], shoulderTop: [0.05, 0.1, 0.01] } as const;
/** furthest the neck bends the head down to the sights, radians */
const CHEEK = 0.65;
/** times the sight line is found again, what is held having turned about its anchor */
const SETTLE = 3;
/** where the spare magazines are, from the hips: x left, y up, z ahead, meters; and how the hand takes one there */
const POUCH = { at: [0.19, -0.02, 0.09], fingers: [0, -0.9, 0.4], palm: [-1, 0, 0] } as const;
/** faster than this the place of the hold did not move but the world was moved under it, meters per second */
const MOVED = 30;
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
  const shoulder = find('upperArmRight');
  const pelvis = find('pelvis');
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
  let carried: { at: Vector3; main: Vector3; support: Vector3; tilt: Vector3 } | null = null;
  /** how far what rests on the body has given way there, to bring the sights the rest of the way to the eye */
  const give = new Vector3();
  /** how the neck has brought the eye to the sights */
  const cheek = new Quaternion();
  const travel = (from: Vector3, to: readonly [number, number, number], most: number): void => {
    const way = new Vector3(...to).sub(from);
    if (way.length() <= most) from.set(...to);
    else from.add(way.setLength(most));
  };

  const spring = createWeaponSpring();
  const reload = createReload();
  /** the support hand away from its grip, in the space of what is held */
  let hand: HandSpot | null = null;
  /** of the place it is held from and the aim, in the last step */
  let before: { at: Vector3; speed: Vector3 | null; yaw: number; pitch: number; shots: number } | null = null;

  /** moves `result` as the mass in compliant arms goes: with the body's pushes, the turns of the aim and the recoil */
  const swing = (result: HeldPlace, holding: Holding, from: Vector3, seconds: number): void => {
    const { mass, fire, sight, anchor } = holding.holdable;
    const { yaw, pitch } = toAngles(new Vector3(0, 0, 1).applyQuaternion(result.turn));
    before ??= { at: from.clone(), speed: null, yaw, pitch, shots: holding.shots ?? 0 };
    if (seconds <= 0) return;
    const speed = from.clone().sub(before.at).divideScalar(seconds);
    const isMoved = speed.length() > MOVED;
    const push = before.speed && !isMoved ? speed.clone().sub(before.speed).divideScalar(seconds) : new Vector3();
    for (; before.shots < (holding.shots ?? 0); before.shots++) spring.kick(fire.kick.back, fire.kick.up);
    const swung = spring.step(seconds, {
      mass, isAiming: holding.isAiming,
      push: push.applyQuaternion(result.turn.clone().invert()),
      turnYaw: wrapAngle(yaw - before.yaw), turnPitch: pitch - before.pitch,
    });
    before = { at: from.clone(), speed: isMoved ? null : speed, yaw, pitch, shots: before.shots };
    // it turns about where it rests on the body, or in the hand
    const about = new Vector3(...(anchor?.at ?? sight.rear));
    const pivot = about.clone().applyQuaternion(result.turn).add(result.position);
    const shift = swung.offset.clone().applyQuaternion(result.turn);
    result.turn.multiply(new Quaternion().setFromAxisAngle(WORLD_UP, swung.yaw))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -swung.pitch));
    result.position.copy(pivot).sub(about.applyQuaternion(result.turn)).add(shift);
  };

  /** the hand changing the magazine, if it is */
  const changeMagazine = (result: HeldPlace, holding: Holding, posed: SegmentPose[], facing: Quaternion, seconds: number): void => {
    const { grips, magazine } = holding.holdable;
    const back = result.turn.clone().invert();
    const local = (grip: GripFrame) => ({ wrist: new Vector3(...grip.wrist), turn: gripTurn(grip) });
    const hip = new Vector3(...POUCH.at).applyQuaternion(facing).add(posed[pelvis]!.start);
    const world = facing.clone().multiply(gripTurn({ ...grips.main, fingers: [...POUCH.fingers], palm: [...POUCH.palm] }));
    hand = grips.support
      ? reload.step(seconds, !!holding.isReloading, {
          grip: local(grips.support), magazine: local(magazine),
          pouch: { wrist: hip.sub(result.position).applyQuaternion(back), turn: back.clone().multiply(world) },
        })
      : null;
    result.reloads = reload.done;
    result.magazine = hand && reload.isOut ? hand.wrist.clone().applyQuaternion(result.turn).add(result.position) : null;
  };

  const towards = (from: number, to: number, most: number) => from + MathUtils.clamp(to - from, -most, most);

  /**
   * Brings the aiming eye onto the sight line by the neck, the face still looking along it; `seconds` worth of turning
   * at a time, and back up with no sights to look through.
   */
  const lowerHead = (posed: SegmentPose[], sights: { from: Vector3; way: Vector3 } | null, most: number): void => {
    const root = neck[0] ?? skull;
    const pivot = posed[root]!.start.clone();
    const wanted = new Quaternion();
    if (sights) {
      // the neck carries the root of the skull round; the head keeps its turn, so the eye stays this far from it
      const arm = posed[skull]!.start.clone().sub(pivot);
      const from = sights.from.clone().sub(posed[eye]!.start).add(posed[skull]!.start);
      // the spot on the line, moved along, as far from the root of the neck as the skull is, or the closest it comes
      const nearest = sights.way.clone().multiplyScalar(pivot.clone().sub(from).dot(sights.way)).add(from);
      const short = Math.sqrt(Math.max(0, arm.lengthSq() - nearest.distanceToSquared(pivot)));
      const spot = nearest.addScaledVector(sights.way, -short).sub(pivot);
      wanted.setFromUnitVectors(arm.normalize(), spot.normalize());
      const angle = wanted.angleTo(new Quaternion());
      if (angle > CHEEK) wanted.slerp(new Quaternion(), 1 - CHEEK / angle);
    }
    cheek.rotateTowards(wanted, most);
    turnAt(posed, root, cheek);
    // the head stays upright to what it looks at
    turnAt(posed, skull, cheek.clone().invert());
  };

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
      const aimNow = (from = posed[eye]!.start) => {
        const { yaw, pitch } = toAngles(holding!.target.clone().sub(from).applyQuaternion(back));
        return {
          yaw: MathUtils.clamp(wrapAngle(yaw), -AIM_RANGE.yaw, AIM_RANGE.yaw),
          pitch: MathUtils.clamp(pitch, -AIM_RANGE.pitch, AIM_RANGE.pitch),
        };
      };
      const aim = holding ? aimNow() : { yaw: 0, pitch: 0 };
      turned.yaw = towards(turned.yaw, aim.yaw * TRUNK_SHARE + (holding?.holdable.bladed ?? 0), most);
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
        cheek.identity();
        give.set(0, 0, 0);
        spring.reset();
        reload.reset();
        before = null;
        hand = null;
        if (look.angleTo(unheld) < 1e-3 && !turned.yaw && !turned.pitch) look = null;
        return null;
      }

      // place, tilt and elbows of the way it is carried travel; the arms follow them
      const { sight, carry, anchor } = holding.holdable;
      const style = holding.isAiming ? carry.aimed : carry.ready;
      const tilt = [...(style.tilt ?? [0, 0]), 0] as [number, number, number];
      carried ??= { at: new Vector3(...style.at), main: new Vector3(...style.elbows.main), support: new Vector3(...style.elbows.support), tilt: new Vector3(...tilt) };
      const step = CARRY_SPEED * seconds;
      travel(carried.at, style.at, step);
      travel(carried.tilt, tilt, step * ELBOW_PACE);
      for (const hand of ['main', 'support'] as const) travel(carried[hand], style.elbows[hand], step * ELBOW_PACE);

      const isThere = look.angleTo(wanted) < 1e-6;
      const lookingAlong = (way: Vector3) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
        new Vector3().crossVectors(WORLD_UP, way).normalize(), new Vector3().crossVectors(way, new Vector3().crossVectors(WORLD_UP, way).normalize()), way));
      /** from the eye, trunk and head having moved it, once the head is there */
      let line = (isThere ? toWay(aimNow()) : look.clone()).applyQuaternion(facing);
      const moving = (result: HeldPlace, from: Vector3): HeldPlace => {
        swing(result, holding, from, seconds);
        changeMagazine(result, holding, posed, facing, seconds);
        return result;
      };
      if (!anchor) {
        const turn = lookingAlong(line);
        // in the space of the aim: x left, y up, z along it
        return moving({ turn, position: carried.at.clone().sub(new Vector3(...sight.rear)).applyQuaternion(turn).add(posed[eye]!.start) }, posed[eye]!.start);
      }

      const bodyAnchor = () => new Vector3(...BODY_ANCHORS[anchor.on]).applyAxisAngle(WORLD_UP, turned.yaw).applyQuaternion(facing).add(posed[shoulder]!.start);
      const place = (): HeldPlace => {
        const along = lookingAlong(line);
        const turn = along.clone().multiply(new Quaternion().setFromAxisAngle(WORLD_UP, carried!.tilt.x))
          .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -carried!.tilt.y));
        return { turn, position: bodyAnchor().add(carried!.at.clone().applyQuaternion(along)).sub(new Vector3(...anchor.at).applyQuaternion(turn)) };
      };
      const rearOf = ({ position, turn }: HeldPlace) => new Vector3(...sight.rear).applyQuaternion(turn).add(position);
      // it rests on the body: the line runs from its rear sight to the target
      for (let i = 0; i < SETTLE; i++) line = toWay(aimNow(rearOf(place()))).applyQuaternion(facing);
      const result = place();
      lowerHead(posed, holding.isAiming ? { from: rearOf(result), way: line } : null, most);
      // what the neck cannot reach, the shoulder gives: the sight line runs through the eye
      const lacking = new Vector3();
      if (holding.isAiming) {
        const along = toWay(aimNow()).applyQuaternion(facing);
        result.turn.premultiply(new Quaternion().setFromUnitVectors(line, along));
        const off = posed[eye]!.start.clone().sub(rearOf(result));
        lacking.copy(off).addScaledVector(along, -off.dot(along));
      }
      travel(give, [lacking.x, lacking.y, lacking.z], step);
      result.position.add(give);
      return moving(result, posed[shoulder]!.start);
    },
    /** the frame of the support hand while it is away from its grip, what is held lying at `place`; else null */
    handAway: (place: HeldPlace): { wrist: Vector3; turn: Quaternion } | null =>
      hand && { wrist: hand.wrist.clone().applyQuaternion(place.turn).add(place.position), turn: place.turn.clone().multiply(hand.turn) },
    /** the side of the elbow of a hand, in the world */
    elbowSide: (hand: 'main' | 'support', facing: Quaternion): Vector3 =>
      carried![hand].clone().applyQuaternion(facing).applyAxisAngle(WORLD_UP, turned.yaw),
  };
}
