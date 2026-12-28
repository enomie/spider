/** A body net as JSON: the points of the left half bound to segments by name, so the file outlives their order. */
import { BODY_COLORS, type BodyColor } from '../../shared/skeleton/body-palette';
import type { BodyNet } from './body-net';
import type { Segment } from './skeleton';

const VERSION = 1;
/** tenth of a millimetre */
const round = (value: number) => Math.round(value * 1e4) / 1e4;

export function writeBodyFile({ points, triangles }: BodyNet, segments: readonly Segment[]): string {
  return JSON.stringify({
    v: VERSION,
    points: points.map(({ p, w }) => ({ p: p.map(round), w: w.map(([i, weight]) => [segments[i]!.id, round(weight)]) })),
    triangles,
  });
}

function check(isOk: boolean, what: string): asserts isOk {
  if (!isOk) throw new Error(`body file: ${what}`);
}

/** throws on anything that is not a body net for these segments */
export function parseBodyFile(text: string, segments: readonly Segment[]): BodyNet {
  const file = JSON.parse(text) as { v?: unknown; points?: unknown; triangles?: unknown } | null;
  check(file?.v === VERSION, 'unknown version');
  check(Array.isArray(file.points) && Array.isArray(file.triangles), 'no points or triangles');
  const points = (file.points as ({ p?: unknown; w?: unknown } | null)[]).map((point) => {
    const { p, w } = point ?? {};
    check(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && (p[0] as number) >= 0, 'bad point');
    check(Array.isArray(w) && w.length > 0 && w.length <= 4, 'bad weights');
    const weights = (w as [unknown, unknown][]).map(([id, weight]) => {
      const index = segments.findIndex((s) => s.id === id);
      check(index >= 0 && typeof weight === 'number' && weight >= 0, `unknown segment or weight ${String(id)}`);
      return [index, weight] as const;
    });
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    check(Math.abs(total - 1) < 0.01, 'weights do not add up to one');
    return { p: p as [number, number, number], w: weights.map(([i, weight]) => [i, weight / total] as const) };
  });
  const triangles = (file.triangles as unknown[]).map((triangle) => {
    check(Array.isArray(triangle) && triangle.length === 4, 'bad triangle');
    const [a, b, c, color] = triangle as [number, number, number, BodyColor];
    check([a, b, c].every((i) => Number.isInteger(i) && i >= 0 && i < points.length), 'corner out of range');
    check(BODY_COLORS.includes(color), 'unknown color');
    return [a, b, c, color] as const;
  });
  return { points, triangles };
}
