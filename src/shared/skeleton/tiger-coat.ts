/** The coat a generated tiger starts with: orange, light below. Both halves wear it alike; the stripes are
 * drawn over it (`animal-coats.ts`). */
import { Vector3 } from 'three';
import type { BodyNet } from '../../core/skeleton/body-net';
import type { Segment } from '../../core/skeleton/skeleton';
import type { BodyColor } from './body-palette';

export function paintTiger(net: BodyNet, segments: readonly Segment[]): BodyNet {
  const triangles = net.triangles.map(([a, b, c]) => {
    const corners = [a, b, c].map((i) => new Vector3(...net.points[i]!.p));
    const normal = corners[1]!.clone().sub(corners[0]!).cross(corners[2]!.clone().sub(corners[0]!)).normalize();
    const [index] = net.points[a]!.w[0]!;
    const { part, name } = segments[index]!.definition;
    const isDigit = /Digit|Tips|thumb|Thumb/.test(name);
    const isLimb = part === 'leg';
    let color: BodyColor = 'orange';
    if (name === 'lowerJaw' || name === 'ear') color = name === 'ear' ? 'black' : 'white';
    // the pads under the paws
    else if ((isDigit || /Toes$/.test(name)) && normal.y < -0.7) color = 'charcoal';
    // fur to the tips: light toes would read as claws, which are drops of their own
    else if (isDigit) color = 'orange';
    else if (normal.y < -0.55 && !isLimb) color = 'cream';
    else if (name === 'skull') color = normal.z > 0.85 ? 'pink' : normal.y < 0 ? 'white' : 'orange';
    return [a, b, c, color] as const;
  });
  return { points: net.points, triangles };
}
