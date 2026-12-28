/** The coat a generated tiger starts with: black stripes over orange, light below. Both halves wear it alike. */
import { Vector3 } from 'three';
import type { BodyNet } from '../../core/skeleton/body-net';
import type { Segment } from '../../core/skeleton/skeleton';
import type { BodyColor } from './body-palette';

/** stripes repeat this far apart, meters, and cover this share */
const SPACING = 0.17;
const BLACK = 0.32;

export function paintTiger(net: BodyNet, segments: readonly Segment[]): BodyNet {
  const triangles = net.triangles.map(([a, b, c]) => {
    const corners = [a, b, c].map((i) => new Vector3(...net.points[i]!.p));
    const middle = corners.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(3);
    const normal = corners[1]!.clone().sub(corners[0]!).cross(corners[2]!.clone().sub(corners[0]!)).normalize();
    const [index] = net.points[a]!.w[0]!;
    const { part, name } = segments[index]!.definition;
    const isDigit = /Digit|Tips|thumb|Thumb/.test(name);
    const isLimb = part === 'leg';
    // rings around legs and tail, slightly slanted bands over the rest
    const along = isLimb ? middle.y + middle.z * 0.3 : middle.z + Math.sin(middle.y * 18) * 0.03;
    const isStripe = (((along / SPACING) % 1) + 1) % 1 < BLACK;
    let color: BodyColor = 'orange';
    if (name === 'lowerJaw' || name === 'ear') color = name === 'ear' ? 'black' : 'white';
    // fur to the tips: light toes would read as claws, which are drops of their own
    else if (isDigit) color = 'orange';
    else if (normal.y < -0.55 && !isLimb) color = 'cream';
    else if (name === 'skull') color = normal.z > 0.85 ? 'pink' : normal.y < 0 ? 'white' : 'orange';
    else if (isStripe) color = 'black';
    return [a, b, c, color] as const;
  });
  return { points: net.points, triangles };
}
