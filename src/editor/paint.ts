/** Coloring triangles of a body net. */
import type { BodyNet } from '../core/skeleton/body-net';
import type { BodyColor } from '../shared/skeleton/body-palette';

/** the same net if nothing changes */
export function paintBodyNet(net: BodyNet, chosen: ReadonlySet<number>, color: BodyColor): BodyNet {
  if ([...chosen].every((i) => net.triangles[i]?.[3] === color)) return net;
  return { ...net, triangles: net.triangles.map((t, i) => (chosen.has(i) ? ([t[0], t[1], t[2], color] as const) : t)) };
}
