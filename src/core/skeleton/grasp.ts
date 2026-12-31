/**
 * How the paws or hands of a skeleton take hold: their digits close by joint angles, and on what is steep reach ahead
 * and lie on the surface, however it is shaped.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Surface } from '../surface';
import { groupOf } from '../../shared/skeleton/skeleton-definition';
import { steepness } from './footwork';
import { RADIANS } from '../math';
import type { JointAngles, Segment, SegmentPose } from '../../shared/skeleton/segment-types';

const LATERAL = new Vector3(1, 0, 0);
/** most a digit seeking the surface stretches back and closes, the steps it searches in, radians, and its speed per second */
const CURL_BACK = Math.PI / 4;
const CURL = Math.PI / 2;
const CURL_STEP = Math.PI / 10;
const CURL_SPEED = 3;
/** seconds from how a digit lies on the floor to how it reaches out to hold */
const OPEN_TIME = 0.65;
/** one paw or hand: its side and the skeleton indices of its last two bones */
export interface Hand {
  side: 'Left' | 'Right';
  isFront: boolean;
  meta: number;
  toes: number;
}

/** how it holds on: how far closed, 0..1, and the surface it lies on */
interface Hold {
  hold: number;
  normal: Vector3;
  /** the digits reach for the surface even where it is flat, as on the top of a ledge */
  isSeeking?: boolean;
}

export function addAngles(a: JointAngles[string], b: NonNullable<JointAngles[string]>): NonNullable<JointAngles[string]> {
  const sum = { ...a };
  for (const key of ['bend', 'twist', 'side', 'slide'] as const) {
    if (b[key] !== undefined) sum[key] = (sum[key] ?? 0) + b[key];
  }
  return sum;
}

export function createGrasp(segments: readonly Segment[], hands: readonly Hand[], surface: Surface) {
  /** bones past the toe joint */
  const metas = new Set(hands.map((hand) => hand.meta));
  const laid = new Set(hands.flatMap(({ meta, toes }) => [meta, toes]));
  const isOnFoot = (i: number): boolean => i >= 0 && (metas.has(i) || isOnFoot(segments[i]!.parent));
  const digits = new Set(segments.flatMap((s, i) => (!laid.has(i) && isOnFoot(s.parent) ? [i] : [])));

  /** the paw each pad and digit belongs to, parents before their children */
  const pawOf = new Map(
    [...digits, ...hands.map((hand) => hand.toes)].sort((a, b) => a - b).map((i) => {
      let above = segments[i]!.parent;
      while (!metas.has(above)) above = segments[above]!.parent;
      return [i, hands.findIndex((hand) => hand.meta === above)] as const;
    }),
  );
  const own = new Vector3();
  const open = new Vector3();
  const hinge = new Vector3();
  const reached = new Vector3();
  const openness = new Map<number, number>();
  /** how far each digit is turned toward the surface, radians */
  const curls = new Map<number, number>();
  /**
   * On what is steep every finger, toe and thumb reaches ahead and then closes until its end touches the surface,
   * however that is shaped.
   */
  const layOn = (poses: SegmentPose[], holds: readonly Hold[], elapsed: number): void => {
    /** where the segments moved so far ended before */
    const before = new Map<number, { end: Vector3; turn: Quaternion }>();
    for (const [i, paw] of pawOf) {
      const { hold, normal, isSeeking } = holds[paw]!;
      const share = hold * (isSeeking ? 1 : steepness(normal));
      // opens and closes at its own pace: from a fist to stretched out is a long way
      const step = elapsed / OPEN_TIME;
      const opened = MathUtils.clamp(share, (openness.get(i) ?? 0) - step, (openness.get(i) ?? 0) + step);
      openness.set(i, opened);
      if (opened < 0.01) {
        curls.delete(i);
        continue;
      }
      const { parent, definition } = segments[i]!;
      const pose = poses[i]!;
      const above = poses[parent]!;
      own.subVectors(pose.end, pose.start).normalize();
      // what hangs on a segment already moved goes with its end
      const moved = before.get(parent);
      const start = moved ? pose.start.clone().add(above.end).sub(moved.end) : pose.start.clone();
      // and turns with it, so a tip keeps its lie against its base; a base on the pad points ahead like the pad
      const turned = moved?.turn.clone() ?? new Quaternion();
      open.copy(own).applyQuaternion(turned);
      if (parent === hands[paw]!.toes) {
        // by the angle the skeleton has between them; fingers curled back under the hand come round on top of it
        let unrolled = definition.direction - segments[parent]!.definition.direction;
        if (unrolled < -90) unrolled += 360;
        const axis = LATERAL.clone().applyQuaternion(pose.orientation.clone().premultiply(turned));
        const opening = new Quaternion().setFromAxisAngle(axis, unrolled * RADIANS * opened);
        open.applyQuaternion(opening);
        turned.premultiply(opening);
      }
      // the digit's own axis: positive closes it, and it stays the same axis wherever the digit points
      hinge.copy(LATERAL).applyQuaternion(pose.orientation).applyQuaternion(turned);
      /** how far the end would be from where it rests on the surface, turned by `turn` toward it */
      const gap = (turn: number): number =>
        surface.distanceTo(reached.copy(open).applyAxisAngle(hinge, turn).multiplyScalar(definition.length).add(start)) -
        definition.thickness[1];
      // the first touch, turning from stretched back toward fully closed; out of reach it closes all the way
      let low = -CURL_BACK;
      let high = low;
      while (high < CURL && gap(high) > 0) {
        low = high;
        high += CURL_STEP;
      }
      for (let step = 0; step < 6; step++) {
        const middle = (low + high) / 2;
        if (gap(middle) > 0) low = middle;
        else high = middle;
      }
      const wanted = Math.min(CURL, (low + high) / 2);
      // it moves there, however the answer leaps from one spot of the surface to the next
      const most = CURL_SPEED * elapsed;
      curls.set(i, MathUtils.clamp(wanted, (curls.get(i) ?? 0) - most, (curls.get(i) ?? 0) + most));
      const curl = new Quaternion().setFromAxisAngle(hinge, curls.get(i)! * opened);
      open.applyQuaternion(curl);
      turned.premultiply(curl);
      before.set(i, { end: pose.end, turn: turned });
      poses[i] = { start, end: start.clone().addScaledVector(open, definition.length), orientation: turned.clone().multiply(pose.orientation) };
    }
  };

  /** joint angles of every digit, its posed ones closed further by `tips` and `thumb` degrees as it holds */
  const gripAngles = (
    posed: JointAngles,
    holds: readonly Hold[],
    { tips, thumb }: { tips: number; thumb: number },
  ): Record<string, NonNullable<JointAngles[string]>> => {
    const grip: Record<string, NonNullable<JointAngles[string]>> = {};
    // flat on the floor; the steeper the surface, the tighter they close
    hands.forEach(({ side, isFront }, paw) => {
      const { hold } = holds[paw]!;
      // with three bones to a digit, the middle one closes as the tip does
      const toes = isFront ? ['frontMiddle', 'frontTips'] : ['hindTips'];
      const thumbs = isFront ? ['thumb', 'thumbMiddle', 'thumbTip'] : ['hindThumb', 'hindThumbTip'];
      const own = [
        ...segments.filter((s) => s.sign === (side === 'Left' ? 1 : -1) && toes.includes(groupOf(s.definition.name))).map((s) => [s.id, tips] as const),
        ...thumbs.map((name) => [`${name}${side}`, thumb] as const),
      ];
      for (const [id, bend] of own) {
        grip[id] = addAngles(posed[groupOf(id.replace(/(Left|Right)$/, ''))], { bend: bend * hold });
      }
    });
    return grip;
  };

  return {
    /** skeleton indices of the digits */
    digits: digits as ReadonlySet<number>,
    gripAngles,
    layOn,
  };
}
