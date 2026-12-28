import { Vector3, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { GECKO } from '../../shared/skeleton/gecko';
import { buildSkeleton, computePose, levelPitch, measureGroundOffset } from './skeleton';

const segments = buildSkeleton(GECKO);
const at = (id: string) => segments.findIndex((s) => s.id === id);
const DIGITS = {
  front: ['thumbTip', 'frontInnerTips', 'frontTips', 'frontOuterTips', 'frontOutmostTips'],
  hind: ['hindThumbTip', 'hindInnerTips', 'hindTips', 'hindOuterTips', 'hindOutmostTips'],
};

/** the gecko standing on level ground */
function stand() {
  const origin = new Vector3(0, GECKO.rootHeight, 0);
  const heading = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), levelPitch(segments));
  const poses = computePose(segments, {}, origin, heading);
  const lift = measureGroundOffset(segments, poses, () => 0);
  for (const pose of poses) for (const point of [pose.start, pose.end]) point.y += lift;
  return poses;
}

describe('gecko skeleton', () => {
  it('stands on all its toes', () => {
    const poses = stand();
    for (const side of ['Left', 'Right']) {
      for (const id of [...DIGITS.front, ...DIGITS.hind]) {
        const i = at(`${id}${side}`);
        expect(i, id).toBeGreaterThanOrEqual(0);
        const bottom = poses[i]!.end.y - segments[i]!.definition.thickness[1];
        expect(Math.abs(bottom), `${id}${side}`).toBeLessThan(0.005);
      }
    }
  });

  it('holds its legs out to the sides and fans its toes', () => {
    const poses = stand();
    for (const [limb, paw] of [['upperArm', 'frontToes'], ['thigh', 'hindToes']] as const) {
      const root = poses[at(`${limb}Left`)]!.start;
      expect(poses[at(`${paw}Left`)]!.start.x).toBeGreaterThan(root.x + 0.02);
      expect(poses[at(`${paw}Right`)]!.start.x).toBeCloseTo(-poses[at(`${paw}Left`)]!.start.x);
    }
    const tips = DIGITS.front.map((id) => poses[at(`${id}Left`)]!.end.x);
    expect([...tips].sort((a, b) => a - b)).toEqual(tips);
  });

  it('is as long and as light as a tokay gecko', () => {
    const poses = stand();
    const points = poses.flatMap((p) => [p.start.z, p.end.z]);
    const length = Math.max(...points) - Math.min(...points);
    expect(length).toBeGreaterThan(0.25);
    expect(length).toBeLessThan(0.4);
    const mass = segments.reduce((sum, s) => sum + s.definition.mass, 0);
    expect(mass).toBeGreaterThan(0.1);
    expect(mass).toBeLessThan(0.3);
  });
});
