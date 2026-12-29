/** The takeover of a skeleton: what its movement poses, from the pose its body got up to. */
import { createTakeover } from '../takeover';
import type { LimbEnd } from './footwork';
import { toLimbBody } from './limb-body';
import type { Segment, SegmentPose } from './skeleton';

export function createCarried(segments: readonly Segment[]) {
  let takeover: ReturnType<typeof createTakeover> | null = null;
  /** simulated since the last pose */
  let elapsed = 0;
  return {
    /** starts from `stood`; returns where its limbs end */
    takeOver(stood: readonly SegmentPose[]): LimbEnd[] {
      const body = toLimbBody(segments, stood, 0);
      takeover = createTakeover(body, stood);
      elapsed = 0;
      return body.limbs.map(({ isFront, side, segments: chain }) => ({ isFront, side, point: stood[chain.at(-1)!]!.end.clone() }));
    },
    advance(dt: number): void {
      elapsed += dt;
    },
    pose(aim: SegmentPose[]): SegmentPose[] {
      if (!takeover) return aim;
      const shown = takeover.step(elapsed, aim);
      elapsed = 0;
      if (takeover.isDone) takeover = null;
      return shown;
    },
    shift(x: number, z: number): void {
      takeover?.shift(x, z);
    },
  };
}
