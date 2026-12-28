/**
 * Getting up: from the pose a creature lies in, through key poses, to the one the movement goes on from. It knows no
 * creature: each hands it segments and their poses. Segments turn against their parent, so they stay joined, and none
 * goes further into the ground than the key poses on both sides do.
 */
import { MathUtils, Vector3 } from 'three';
import type { RagdollPose, RagdollSegment } from './ragdoll';

export interface KeyPose {
  poses: readonly RagdollPose[];
  /** seconds from the one before */
  duration: number;
}

export interface RiseOptions {
  segments: readonly Pick<RagdollSegment, 'parent' | 'length' | 'thickness'>[];
  from: readonly RagdollPose[];
  keys: readonly KeyPose[];
  /** height of the ground under it */
  ground: number;
  /**
   * Segments that go to their place in the world by themselves rather than turning against their parent, each this many
   * seconds late: a long body rolls over one node after the other. Those hanging on them go along.
   */
  delays?: ReadonlyMap<number, number>;
}

const UP = new Vector3(0, 1, 0);

export function createRise({ segments, from, keys, ground, delays = new Map() }: RiseOptions) {
  const latest = Math.max(0, ...delays.values());
  const copy = (poses: readonly RagdollPose[]) =>
    poses.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() }));
  const stations = [copy(from), ...keys.map(({ poses }) => copy(poses))];
  /** each segment as its parent sees it */
  const local = (poses: readonly RagdollPose[]) =>
    segments.map(({ parent }, i) => {
      const { start, orientation } = poses[i]!;
      if (parent < 0 || delays.has(i)) return { offset: start.clone(), turn: orientation.clone() };
      const back = poses[parent]!.orientation.clone().invert();
      return { offset: start.clone().sub(poses[parent]!.start).applyQuaternion(back), turn: back.multiply(orientation) };
    });
  /** how far its lowest surface is above the ground, and its lowest joint */
  const clearance = (poses: readonly RagdollPose[], isSurface: boolean) =>
    Math.min(...poses.map(({ start, end }, i) => {
      const [near, far] = isSurface ? segments[i]!.thickness : [0, 0];
      return Math.min(start.y - near, end.y - far);
    })) - ground;

  let index = 0;
  let time = 0;

  const read = (): RagdollPose[] => {
    if (index >= keys.length) return copy(stations.at(-1)!);
    const [before, after] = [stations[index]!, stations[index + 1]!];
    const shareAfter = (delay: number) => MathUtils.smoothstep((time - delay) / keys[index]!.duration, 0, 1);
    /** of the whole, for the lift */
    const share = shareAfter(latest / 2);
    const [a, b] = [local(before), local(after)];
    const out: RagdollPose[] = [];
    segments.forEach(({ parent, length }, i) => {
      // what hangs on one that is late is as late
      let late = i;
      while (late >= 0 && !delays.has(late)) late = segments[late]!.parent;
      const own = shareAfter(delays.get(late) ?? 0);
      const start = a[i]!.offset.clone().lerp(b[i]!.offset, own);
      const orientation = a[i]!.turn.clone().slerp(b[i]!.turn, own);
      if (parent >= 0 && !delays.has(i)) {
        start.applyQuaternion(out[parent]!.orientation).add(out[parent]!.start);
        orientation.premultiply(out[parent]!.orientation);
      }
      out.push({ start, orientation, end: UP.clone().multiplyScalar(length).applyQuaternion(orientation).add(start) });
    });
    const lift = Math.max(0, ...[true, false].map((isSurface) => {
      const allowed = MathUtils.lerp(Math.min(0, clearance(before, isSurface)), Math.min(0, clearance(after, isSurface)), share);
      return allowed - clearance(out, isSurface);
    }));
    for (const { start, end } of out) {
      start.y += lift;
      end.y += lift;
    }
    return out;
  };

  return {
    update(dt: number): RagdollPose[] {
      time += dt;
      while (index < keys.length && time >= keys[index]!.duration + latest) time -= keys[index++]!.duration + latest;
      return read();
    },
    get isDone() {
      return index >= keys.length;
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      for (const { start, end } of stations.flat()) {
        start.x -= x;
        start.z -= z;
        end.x -= x;
        end.z -= z;
      }
    },
  };
}
