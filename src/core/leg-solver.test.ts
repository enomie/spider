import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WOLF_SPIDER as SHIPPED_WOLF_SPIDER } from '../shared/presets';
import type { SegmentDefinition } from '../shared/creature-definition';
import { atModelSize } from '../shared/creature-scale';
import { computeLegPoints, solveLeg, type LegChain } from './leg-solver';

const WOLF_SPIDER = atModelSize(SHIPPED_WOLF_SPIDER);

const chain = (side: 1 | -1, segments: readonly SegmentDefinition[]): LegChain => ({
  mount: new Vector3(0.2 * side, 0, 0),
  side,
  heading: 70,
  segments,
});

const solve = (leg: LegChain, target: Vector3) => {
  const angles: number[] = [];
  const points = Array.from({ length: leg.segments.length + 1 }, () => new Vector3());
  solveLeg(leg, target, angles, points);
  return { angles, points, foot: points[leg.segments.length]! };
};

const wolf = WOLF_SPIDER.legs[0]!.segments;
const twoSegments = [wolf[0]!, wolf[1]!];
const sixSegments = [...wolf, wolf[3]!, wolf[3]!];

describe('leg solver', () => {
  it.each([1, -1] as const)('reaches a target near the rest point (side %i)', (side) => {
    const leg = chain(side, wolf);
    const rest = solve(leg, new Vector3(0, -10, 0));
    computeLegPoints(leg, wolf.map((s) => s.joint.rest), rest.points);
    const target = rest.points[wolf.length]!.clone().add(new Vector3(0.1 * side, -0.05, 0.15));
    expect(solve(leg, target).foot.distanceTo(target)).toBeLessThan(0.01);
  });

  it.each([twoSegments, wolf, sixSegments])('keeps joint ranges for an unreachable target', (...segments) => {
    const { angles } = solve(chain(1, segments), new Vector3(-5, 4, -3));
    segments.forEach(({ joint }, i) => {
      expect(angles[i]).toBeGreaterThanOrEqual(joint.min);
      expect(angles[i]).toBeLessThanOrEqual(joint.max);
    });
  });

  it('keeps segment lengths', () => {
    const { points } = solve(chain(1, sixSegments), new Vector3(1, -0.3, 0.4));
    sixSegments.forEach(({ length }, i) => {
      expect(points[i + 1]!.distanceTo(points[i]!)).toBeCloseTo(length, 6);
    });
  });
});
