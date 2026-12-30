import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import boots from '../../shared/skeleton/bodies/humanoid-legs-swarmfront-boots.json';
import base from '../../shared/skeleton/bodies/humanoid-legs.json';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { buildSkeleton, computePose } from './skeleton';

const segments = buildSkeleton(HUMANOID);
const poses = computePose(segments, {}, new Vector3(0, HUMANOID.rootHeight, 0));
/** the ends of the left toe bones, with their thickness */
const toeEnds = segments.flatMap((segment, i) =>
  /^hind(Tips\d|ThumbTip)Left$/.test(segment.id) ? [{ id: segment.id, end: poses[i]!.end, radius: segment.definition.thickness[1] }] : []);

describe.each([['humanoid-legs', base], ['humanoid-legs-swarmfront-boots', boots]] as const)('%s', (_name, file) => {
  /** front edge of the left sole, from the inner to the outer side */
  const front = file.points.map(({ p }) => p as [number, number, number]).filter(([x, y, z]) => x > 0 && y < 0.01 && z > 0.05).sort((a, b) => a[0] - b[0]);
  /** how far ahead the sole reaches at this distance from the middle */
  const reachAt = (x: number) => {
    const i = front.findIndex((p) => p[0] >= x);
    const [from, to] = [front[i - 1]!, front[i]!];
    return from[2] + ((to[2] - from[2]) * (x - from[0])) / (to[0] - from[0]);
  };

  it('covers every toe bone', () => {
    expect(toeEnds.length).toBe(5);
    for (const { id, end, radius } of toeEnds) expect(reachAt(end.x), id).toBeGreaterThanOrEqual(end.z + radius);
  });
});
