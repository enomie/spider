import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createTiger, TIGER } from '../../shared/skeleton/tiger';
import { paintTiger } from '../../shared/skeleton/tiger-coat';
import { parseBodyFile, writeBodyFile } from './body-file';
import { fitBodyNet } from './body-fit';
import { createBodyNet, mirrorBodyNet } from './body-net';
import { buildSkeleton, computePose, resize } from './skeleton';

const bindOf = (definition = TIGER) => {
  const segments = buildSkeleton(definition);
  return { segments, poses: computePose(segments, {}, new Vector3()) };
};
const tiger = bindOf();
const net = paintTiger(createBodyNet(tiger.segments, tiger.poses), tiger.segments);

describe('tiger coat', () => {
  it('has orange fur, black stripes and a light belly, on both halves alike', () => {
    const colors = new Set(net.triangles.map((t) => t[3]));
    expect([...colors]).toEqual(expect.arrayContaining(['orange', 'black', 'cream']));
    const whole = mirrorBodyNet(net, tiger.segments);
    expect(whole.triangles.slice(net.triangles.length).map((t) => t[3])).toEqual(net.triangles.map((t) => t[3]));
  });
});

describe('body file', () => {
  it('gives back the net it was written from', () => {
    const read = parseBodyFile(writeBodyFile(net, tiger.segments, 'tiger'), tiger.segments, 'tiger');
    expect(read.triangles).toEqual(net.triangles);
    expect(read.points.length).toBe(net.points.length);
    read.points.forEach((point, i) => {
      point.p.forEach((value, axis) => expect(value).toBeCloseTo(net.points[i]!.p[axis]!, 3));
      expect(point.w.map(([s]) => s)).toEqual(net.points[i]!.w.map(([s]) => s));
    });
  });

  const good = () => JSON.parse(writeBodyFile(net, tiger.segments, 'tiger')) as { v: number; of: string; points: { p: number[]; w: [string, number][] }[]; triangles: unknown[][] };
  it.each([
    ['the file of another body', (f: ReturnType<typeof good>) => (f.of = 'humanoid-head')],
    ['another version', (f: ReturnType<typeof good>) => (f.v = 2)],
    ['an unknown segment', (f: ReturnType<typeof good>) => (f.points[0]!.w = [['wing', 1]])],
    ['a point on the right', (f: ReturnType<typeof good>) => (f.points[0]!.p = [-1, 0, 0])],
    ['weights not adding up', (f: ReturnType<typeof good>) => (f.points[0]!.w = [['chest', 0.5]])],
    ['a corner out of range', (f: ReturnType<typeof good>) => (f.triangles[0] = [0, 1, 999999, 'orange'])],
    ['an unknown color', (f: ReturnType<typeof good>) => (f.triangles[0] = [0, 1, 2, 'neon'])],
  ])('refuses %s', (_, spoil) => {
    const file = good();
    spoil(file);
    expect(() => parseBodyFile(JSON.stringify(file), tiger.segments, 'tiger')).toThrow();
  });
});

describe('fitting a body net', () => {
  it('leaves it alone on the skeleton it was made on', () => {
    const fitted = fitBodyNet(net, tiger, tiger)!;
    fitted.points.forEach((point, i) => point.p.forEach((value, axis) => expect(value).toBeCloseTo(net.points[i]!.p[axis]!, 5)));
  });

  it('grows with the skeleton and keeps the middle line', () => {
    const big = bindOf(resize(TIGER, { size: 2, legs: 1, trunk: 1 }));
    const fitted = fitBodyNet(net, tiger, big)!;
    fitted.points.forEach((point, i) => {
      point.p.forEach((value, axis) => expect(value).toBeCloseTo(net.points[i]!.p[axis]! * 2, 2));
      expect(point.p[0] === 0).toBe(net.points[i]!.p[0] === 0);
    });
  });

  it('gives up where the skeleton lacks a segment', () => {
    expect(fitBodyNet(net, tiger, bindOf(createTiger(2)))).toBeUndefined();
  });
});
