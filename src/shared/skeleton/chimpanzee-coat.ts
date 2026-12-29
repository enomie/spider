/** The coat a generated chimpanzee starts with: black fur, a bare face, ears, hands and feet. */
import { Vector3 } from 'three';
import type { BodyNet } from '../../core/skeleton/body-net';
import type { Segment, SegmentPose } from '../../core/skeleton/skeleton';
import type { BodyColor } from './body-palette';
import { findHead } from './chimpanzee-face';

const BARE = /^(frontToes|hindToes|metacarpus|metatarsus)$|Digit|Tips|thumb|Thumb/;

export function paintChimpanzee(net: BodyNet, segments: readonly Segment[], poses: readonly SegmentPose[]): BodyNet {
  const { eye, ear } = findHead(segments, poses);
  const triangles = net.triangles.map(([a, b, c]) => {
    const middle = [a, b, c].reduce((sum, i) => sum.add(new Vector3(...net.points[i]!.p)), new Vector3()).divideScalar(3);
    const { name, part } = segments[net.points[a]!.w[0]![0]]!.definition;
    // below the brow and ahead of the temples, an oval around the nose
    const isFace =
      part === 'head' && middle.z > eye.z - 0.03 && middle.y < eye.y + 0.014 && Math.hypot(middle.x, (middle.y - eye.y + 0.03) * 0.8) < 0.062;
    const isNostril = Math.hypot(middle.x - 0.012, middle.y - eye.y + 0.036) < 0.007 && middle.z > eye.z + 0.02;
    const isMouth = Math.abs(middle.y - eye.y + 0.062) < 0.006 && middle.x < 0.036 && middle.z > eye.z - 0.01;
    let color: BodyColor = BARE.test(name) ? 'charcoal' : 'black';
    if (middle.distanceTo(ear.end) < 0.045) color = 'brown';
    else if (isFace) color = isNostril || isMouth ? 'charcoal' : 'brown';
    return [a, b, c, color] as const;
  });
  return { points: net.points, triangles };
}
