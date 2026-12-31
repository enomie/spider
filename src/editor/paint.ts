/** Coloring triangles of a body net. */
import { isFigureColor, type BodyColor } from '../shared/skeleton/body-palette';
import type { BodyNet } from '../shared/skeleton/body-net-types';

/** the same net if nothing changes */
export function paintBodyNet(net: BodyNet, chosen: ReadonlySet<number>, color: BodyColor): BodyNet {
  if ([...chosen].every((i) => net.triangles[i]?.[3] === color)) return net;
  return { ...net, triangles: net.triangles.map((t, i) => (chosen.has(i) ? ([t[0], t[1], t[2], color] as const) : t)) };
}

/** the humanoid's own colors paint no other figure */
export const brushFor = (brush: BodyColor, isHumanoid: boolean): BodyColor => (isFigureColor(brush) && !isHumanoid ? 'black' : brush);
