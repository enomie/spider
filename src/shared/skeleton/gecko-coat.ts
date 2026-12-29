/** The coat a generated gecko starts with: slate with orange spots, light below, as a tokay wears it. */
import { Vector3 } from 'three';
import type { BodyNet } from '../../core/skeleton/body-net';
import type { Segment, SegmentPose } from '../../core/skeleton/skeleton';
import type { BodyColor } from './body-palette';
import { findSkull } from './gecko-head';

/** size of one spot cell in the pose the net is made in, meters, and the share of cells that are spots */
const SPOT = 0.1;
const SPOTTED = 0.22;

/** the same number for the same place, so a coat never changes between two starts */
function noise({ x, y, z }: Vector3): number {
  const value = Math.sin(Math.floor(x / SPOT) * 12.9898 + Math.floor(y / SPOT) * 78.233 + Math.floor(z / SPOT) * 37.719) * 43758.5453;
  return value - Math.floor(value);
}

export function paintGecko(net: BodyNet, segments: readonly Segment[], poses: readonly SegmentPose[]): BodyNet {
  const skull = findSkull(segments, poses).start;
  const triangles = net.triangles.map(([a, b, c]) => {
    const corners = [a, b, c].map((i) => new Vector3(...net.points[i]!.p));
    const middle = corners.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(3);
    const normal = corners[1]!.clone().sub(corners[0]!).cross(corners[2]!.clone().sub(corners[0]!)).normalize();
    const { part, name } = segments[net.points[a]!.w[0]![0]]!.definition;
    const isToe = /Tips|Tip$/.test(name);
    let color: BodyColor = 'slate';
    // the mouth runs along the side of the head
    const isMouth = part === 'head' && Math.abs(middle.y - skull.y + 0.05) < 0.011 && middle.z > skull.z + 0.1;
    if (isMouth) color = 'charcoal';
    else if (isToe) color = 'cream';
    else if (name === 'lowerJaw' || (normal.y < -0.55 && part !== 'leg')) color = 'cream';
    else if (noise(middle) < SPOTTED) color = 'orange';
    return [a, b, c, color] as const;
  });
  return { points: net.points, triangles };
}
