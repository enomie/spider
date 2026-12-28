import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { mirrorBodyNet } from '../core/skeleton/body-net';
import { bindHumanoid, loadHumanoidBody, loadPartBody } from './body-library';
import { BASE_CHOICE, HUMANOID_PARTS } from './part-variants';

const bind = bindHumanoid();
const net = loadHumanoidBody(bind);
const whole = mirrorBodyNet(net, bind.segments);
const poseOf = (id: string) => bind.poses[bind.segments.findIndex((s) => s.id === id)]!;

describe('humanoid body', () => {
  it('stands on its soles and is as tall as its skeleton', () => {
    const heights = net.points.map(({ p }) => p[1]);
    expect(Math.min(...heights)).toBeCloseTo(0, 1);
    expect(Math.max(...heights)).toBeGreaterThan(1.7);
    expect(Math.max(...heights)).toBeLessThan(1.85);
  });

  it('holds its arms out to the hands of the skeleton', () => {
    const hand = poseOf('metacarpusLeft').start;
    const nearest = Math.min(...net.points.map(({ p }) => new Vector3(...p).distanceTo(hand)));
    expect(nearest).toBeLessThan(0.07);
  });

  it('has at most four weights a point, adding up to one', () => {
    for (const { w } of whole.points) {
      expect(w.length).toBeLessThanOrEqual(4);
      expect(w.reduce((sum, [, weight]) => sum + weight, 0)).toBeCloseTo(1, 4);
    }
  });

  it('is closed at its seams', () => {
    // the parts keep their own points on a seam ring, so edges are told apart by place
    const key = (i: number) => whole.points[i]!.p.map((v) => v.toFixed(3)).join();
    const edges = new Set(whole.triangles.flatMap(([a, b, c]) => [`${key(a)}>${key(b)}`, `${key(b)}>${key(c)}`, `${key(c)}>${key(a)}`]));
    const open = [...edges].filter((edge) => !edges.has(edge.split('>').reverse().join('>')));
    // only the eye openings are open, filled by the balls behind them
    const seams = open.filter((edge) => Number(edge.split(',')[1]) < 1.55);
    expect(seams).toEqual([]);
  });
});

describe('seam rings', () => {
  // neck, belt and wrists: every locked point has a locked partner at the same place, in this or another part
  it('are locked on both sides of every seam', () => {
    const locked = HUMANOID_PARTS.flatMap((part) => loadPartBody(part, bind).points.filter((point) => point.isLocked));
    expect(locked.length).toBeGreaterThan(20);
    for (const { p } of locked) expect(locked.filter((other) => other.p.join() === p.join()).length).toBeGreaterThan(1);
  });
});

describe('a variant without a file', () => {
  it('gives way to the base part', () => {
    expect(loadHumanoidBody(bind, { ...BASE_CHOICE, head: 'nobody' }).points.length).toBe(net.points.length);
  });
});
