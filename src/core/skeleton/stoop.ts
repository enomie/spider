/** Bending over to something on the ground: the back bends, the head looks on ahead, body and load stay over the feet. */
import { Quaternion, Vector3 } from 'three';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** going down for something: radians the back bends over, and meters the hips sink besides */
export const DOWN = { bend: 1.2, squat: 0.36 };
/** how fast back and hips go, radians and meters per second */
export const BEND_RATE = 1.4;
export const SQUAT_RATE = 0.45;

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

export function createStoop(segments: readonly Segment[]) {
  const below = (id: string): [number, ReadonlySet<number>] => {
    const root = segments.findIndex((segment) => segment.id === id);
    const found = new Set([root]);
    segments.forEach(({ parent }, i) => found.has(parent) && found.add(i));
    return [root, found];
  };
  const back = below('lowerBack');
  const head = below('skull');
  const turnAt = (posed: SegmentPose[], [root, among]: [number, ReadonlySet<number>], turn: Quaternion): void => {
    const pivot = posed[root]!.start.clone();
    for (const i of among) {
      const { start, end, orientation } = posed[i]!;
      const move = (point: Vector3) => point.clone().sub(pivot).applyQuaternion(turn).add(pivot);
      posed[i] = { start: move(start), end: move(end), orientation: turn.clone().multiply(orientation) };
    }
  };
  return {
    /** whether these bones can do it */
    can: back[0] >= 0 && head[0] >= 0,
    /** bends the back of `posed`, of a body turned `yaw`, by `bend` radians */
    bend(posed: SegmentPose[], yaw: Quaternion, bend: number): void {
      const side = new Vector3(1, 0, 0).applyQuaternion(yaw);
      turnAt(posed, back, new Quaternion().setFromAxisAngle(side, bend));
      turnAt(posed, head, new Quaternion().setFromAxisAngle(side, -bend * 0.7));
    },
    /** shifts `posed` so that the middle of body and `load` is where `upright` was, along the facing */
    balance(posed: SegmentPose[], yaw: Quaternion, upright: Vector3, load?: { position: Vector3; mass: number }): void {
      const now = new Vector3();
      const mass = centerOfMass(segments, posed, now);
      if (load) now.lerp(load.position, load.mass / (mass + load.mass));
      const ahead = new Vector3(0, 0, 1).applyQuaternion(yaw);
      const shift = ahead.clone().multiplyScalar(-now.sub(upright).dot(ahead));
      posed.forEach(({ start, end, orientation }, i) => (posed[i] = { start: start.clone().add(shift), end: end.clone().add(shift), orientation }));
    },
  };
}
