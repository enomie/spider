/** The takeover of a skeleton: what its movement poses, from the pose its body got up to. */
import type { Surface } from '../surface';
import { createTakeover } from '../takeover';
import { toLimbBody } from './limb-body';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

export function createCarried(segments: readonly Segment[], surface: Surface) {
  let takeover: ReturnType<typeof createTakeover> | null = null;
  /** simulated since the last pose */
  let elapsed = 0;
  return {
    /** starts from `stood` */
    takeOver(stood: readonly SegmentPose[]): void {
      takeover = createTakeover(toLimbBody(segments, stood, 0), stood, surface);
      elapsed = 0;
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
