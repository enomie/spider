import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { bindHumanoid } from '../../app/body-library';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { createBodyNet, mirrorBodyNet } from './body-net';
import { createHandNet } from './hand-net';
import { buildSkeleton, computePose } from './skeleton';

const bind = bindHumanoid();
/** a wrist ring of eight points around the start of the hand bone */
const wrist = Array.from({ length: 8 }, (_, i) => {
  const angle = (i / 8) * Math.PI * 2;
  const center = bind.poses[bind.segments.findIndex((s) => s.id === 'metacarpusLeft')]!.start;
  return { p: [center.x, center.y + Math.sin(angle) * 0.027, center.z + Math.cos(angle) * 0.038] as const, w: [] };
});
const net = createHandNet(bind.segments, bind.poses, wrist, 'Left');
const edges = net.triangles.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]] as const);
const keys = new Set(edges.map(([a, b]) => `${a},${b}`));

describe('hand net', () => {
  it('is one surface, open only at the wrist', () => {
    expect(keys.size).toBe(edges.length);
    const open = edges.filter(([a, b]) => !keys.has(`${b},${a}`));
    expect(open).toHaveLength(wrist.length);
    expect(open.every(([a, b]) => a < wrist.length && b < wrist.length)).toBe(true);
  });

  it('faces outward', () => {
    const at = (i: number) => new Vector3(...net.points[i]!.p).sub(new Vector3(...wrist[0]!.p));
    const volume = net.triangles.reduce((sum, [a, b, c]) => sum + at(a).dot(at(b).cross(at(c))) / 6, 0);
    expect(volume).toBeGreaterThan(0);
  });

  it('has every finger and the thumb on bones of its own', () => {
    const used = new Set(net.points.flatMap(({ w }) => w.map(([i]) => bind.segments[i]!.id)));
    for (const name of ['frontTips1', 'frontTips2', 'frontTips3', 'frontTips4', 'thumbTip']) expect(used).toContain(`${name}Left`);
  });

  it('has no point left over', () => {
    expect(new Set(net.triangles.flatMap(([a, b, c]) => [a, b, c])).size).toBe(net.points.length);
  });
});

describe('a knuckle walker’s hands', () => {
  const ape = buildSkeleton(CHIMPANZEE);
  const full = mirrorBodyNet(createBodyNet(ape, computePose(ape, {}, new Vector3()), { detail: 0.5 }), ape);
  /** every point reachable over edges from the first one of the trunk */
  const reached = new Set([0]);
  for (let grown = true; grown; ) {
    grown = false;
    for (const [a, b, c] of full.triangles) {
      const corners = [a, b, c];
      if (corners.some((i) => reached.has(i)) && !corners.every((i) => reached.has(i))) {
        corners.forEach((i) => reached.add(i));
        grown = true;
      }
    }
  }

  it('are one surface with the arms', () => {
    const fingers = full.points.flatMap(({ w }, i) => (/^front(Digit|Tips)/.test(ape[w[0]![0]]!.definition.name) ? [i] : []));
    expect(fingers.length).toBeGreaterThan(0);
    expect(fingers.filter((i) => !reached.has(i))).toEqual([]);
  });

  it('are closed, each edge between two triangles', () => {
    const edges = full.triangles.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]] as const);
    const count = new Map<string, number>();
    for (const [a, b] of edges) count.set(`${a},${b}`, (count.get(`${a},${b}`) ?? 0) + 1);
    const isOfHand = (i: number) => /^(metacarpus|front|thumb)/.test(ape[full.points[i]!.w[0]![0]]!.definition.name);
    const open = edges.filter(([a, b]) => isOfHand(a) && isOfHand(b) && (count.get(`${a},${b}`) !== 1 || count.get(`${b},${a}`) !== 1));
    expect(open).toEqual([]);
  });
});
