import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { bindGecko, loadGeckoBody } from '../../app/body-library';
import { GECKO } from '../../shared/skeleton/gecko';
import { buildSkeleton, computePose } from './skeleton';

const segments = buildSkeleton(GECKO);
const net = loadGeckoBody({ segments, poses: computePose(segments, {}, new Vector3()) });

describe('gecko body', () => {
  it('is as small as the gecko', () => {
    const along = net.points.map(({ p }) => p[2]);
    const length = Math.max(...along) - Math.min(...along);
    expect(length).toBeGreaterThan(0.2);
    expect(length).toBeLessThan(0.45);
  });

  it('gives every toe a tube of its own', () => {
    const toes = bindGecko().segments.flatMap(({ definition, sign }, i) => (sign === 1 && /^(front|hind)Inner$/.test(definition.name) ? [i] : []));
    expect(toes).toHaveLength(2);
    for (const toe of toes) {
      expect(net.points.filter(({ w }) => w.length === 1 && w[0]![0] === toe).length).toBeGreaterThanOrEqual(10);
    }
  });
});
