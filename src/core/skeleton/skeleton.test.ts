import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TIGER } from '../../shared/skeleton/tiger';
import { buildSkeleton, computePose, levelPitch, measureGroundOffset, resize, type JointAngles, type Segment } from './skeleton';

const segments = buildSkeleton(TIGER);
const indexOf = (id: string, list: readonly Segment[] = segments) => list.findIndex((s) => s.id === id);
const PAWS = ['frontToesLeft', 'frontToesRight', 'hindToesLeft', 'hindToesRight'];

/** lowest point of every paw, standing on level ground */
function standingPaws(list: readonly Segment[], pitch: number, angles: JointAngles = {}): number[] {
  const origin = new Vector3(0, TIGER.rootHeight, 0);
  const heading = computePose(list, {}, origin)[0]!.orientation.clone().identity();
  heading.setFromAxisAngle(new Vector3(1, 0, 0), pitch);
  const poses = computePose(list, angles, origin, heading);
  const lift = measureGroundOffset(list, poses, () => 0);
  return PAWS.map((id) => {
    const i = indexOf(id, list);
    const [near, far] = list[i]!.definition.thickness;
    return Math.min(poses[i]!.start.y - near, poses[i]!.end.y - far) + lift;
  });
}

describe('tiger skeleton', () => {
  it('has every joint resting inside its range', () => {
    for (const { definition } of segments) {
      for (const range of [definition.joint?.bend, definition.joint?.twist, definition.joint?.side]) {
        if (!range) continue;
        expect(range[0], definition.name).toBeLessThanOrEqual(0);
        expect(range[1], definition.name).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('mirrors left and right', () => {
    const poses = computePose(segments, {}, new Vector3());
    for (const { id } of segments.filter((s) => s.id.endsWith('Left'))) {
      const left = poses[indexOf(id)]!.end;
      const right = poses[indexOf(id.replace('Left', 'Right'))]!.end;
      expect(right.x).toBeCloseTo(-left.x);
      expect(right.y).toBeCloseTo(left.y);
      expect(right.z).toBeCloseTo(left.z);
    }
  });

  it('has an ear on each side, standing up from the skull', () => {
    const poses = computePose(segments, {}, new Vector3());
    const skull = poses[indexOf('skull')]!;
    for (const id of ['earLeft', 'earRight']) {
      const i = indexOf(id);
      expect(segments[segments[i]!.parent]!.id).toBe('skull');
      expect(poses[i]!.end.y).toBeGreaterThan(skull.start.y + segments[indexOf('skull')]!.definition.thickness[0]);
    }
  });

  it('has an eye on each side of the skull, looking ahead', () => {
    const poses = computePose(segments, {}, new Vector3());
    for (const id of ['eyeLeft', 'eyeRight']) {
      const i = indexOf(id);
      expect(segments[segments[i]!.parent]!.id).toBe('skull');
      expect(poses[i]!.end.z).toBeGreaterThan(poses[i]!.start.z);
    }
  });

  it('has the mass of a large male', () => {
    const mass = segments.reduce((sum, s) => sum + s.definition.mass, 0);
    expect(mass).toBeGreaterThan(200);
    expect(mass).toBeLessThan(260);
  });

  it('stands with all four paws on level ground', () => {
    for (const height of standingPaws(segments, levelPitch(segments))) expect(height).toBeCloseTo(0, 2);
  });

  it('still stands on all four with other proportions', () => {
    const other = buildSkeleton(resize(TIGER, { size: 0.8, legs: 1.3, trunk: 0.8 }));
    for (const height of standingPaws(other, levelPitch(other))) expect(height).toBeCloseTo(0, 2);
  });

  it('keeps all four paws down while the back is bent', () => {
    const angles = { lowerBack: { bend: -25 }, chest: { bend: -15 } };
    for (const height of standingPaws(segments, levelPitch(segments, angles), angles)) expect(height).toBeCloseTo(0, 2);
  });

  it('holds a joint inside its range', () => {
    const origin = new Vector3();
    const atLimit = computePose(segments, { lowerJaw: { bend: 50 } }, origin);
    const beyond = computePose(segments, { lowerJaw: { bend: 500 } }, origin);
    const i = indexOf('lowerJaw');
    expect(beyond[i]!.end.distanceTo(atLimit[i]!.end)).toBeCloseTo(0);
    expect(atLimit[i]!.end.y).toBeLessThan(computePose(segments, {}, origin)[i]!.end.y);
  });

  it('keeps the segments joined while the back bends', () => {
    const poses = computePose(segments, { lowerBack: { bend: 25 }, chest: { side: 15 } }, new Vector3());
    const back = poses[indexOf('lowerBack')]!;
    expect(poses[indexOf('chest')]!.start.distanceTo(back.end)).toBeCloseTo(0);
  });
});

describe('tiger tail', () => {
  const tail = segments.filter((s) => s.definition.part === 'tail').map((s) => s.definition);
  const pelvis = segments[indexOf('pelvis')]!.definition;

  it('leaves the pelvis in line with the spine', () => {
    // 180 is straight back along a level pelvis
    expect(Math.abs(tail[0]!.direction - 180)).toBeLessThan(15);
    expect(tail[0]!.thickness[0]).toBeGreaterThan(pelvis.thickness[0] * 0.6);
  });

  it('curves and tapers without a kink', () => {
    for (let i = 1; i < tail.length; i++) {
      expect(Math.abs(tail[i]!.direction - tail[i - 1]!.direction)).toBeLessThanOrEqual(20);
      expect(tail[i]!.thickness[0]).toBeCloseTo(tail[i - 1]!.thickness[1]);
    }
  });
});
