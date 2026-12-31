/** A body net as JSON: the points of the left half bound to segments by name, so the file outlives their order. */
import { BODY_COLORS, type BodyColor } from '../../shared/skeleton/body-palette';
import type { BodyNet } from '../../shared/skeleton/body-net-types';
import type { Segment } from '../../shared/skeleton/segment-types';

const VERSION = 1;
/** tenth of a millimetre */
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** `of` names what the net is the body of, as its file is named */
export function writeBodyFile({ points, triangles }: BodyNet, segments: readonly Segment[], of: string): string {
  return JSON.stringify({
    v: VERSION,
    of,
    points: points.map(({ p, w, isLocked }) => ({
      p: p.map(round),
      w: w.map(([i, weight]) => [segments[i]!.id, round(weight)]),
      ...(isLocked && { isLocked }),
    })),
    triangles,
  });
}

function check(isOk: boolean, what: string): asserts isOk {
  if (!isOk) throw new Error(`body file: ${what}`);
}

/** throws on anything that is not the body net of `of` for these segments */
export function parseBodyFile(text: string, segments: readonly Segment[], of: string): BodyNet {
  const file = JSON.parse(text) as { v?: unknown; of?: unknown; points?: unknown; triangles?: unknown } | null;
  check(file?.v === VERSION, 'unknown version');
  check(file.of === of, `not the body of ${of}`);
  check(Array.isArray(file.points) && Array.isArray(file.triangles), 'no points or triangles');
  const points = (file.points as ({ p?: unknown; w?: unknown; isLocked?: unknown } | null)[]).map((point) => {
    const { p, w, isLocked } = point ?? {};
    check(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && (p[0] as number) >= 0, 'bad point');
    check(Array.isArray(w) && w.length > 0 && w.length <= 4, 'bad weights');
    const weights = (w as [unknown, unknown][]).map(([id, weight]) => {
      const index = segments.findIndex((s) => s.id === id);
      check(index >= 0 && typeof weight === 'number' && weight >= 0, `unknown segment or weight ${String(id)}`);
      return [index, weight] as const;
    });
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    check(Math.abs(total - 1) < 0.01, 'weights do not add up to one');
    return {
      p: p as [number, number, number],
      w: weights.map(([i, weight]) => [i, weight / total] as const),
      ...(isLocked === true && { isLocked }),
    };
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
