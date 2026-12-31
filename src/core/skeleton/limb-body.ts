/** The body description of a skeleton animal or the humanoid: its trunk, its limbs and which way it faces. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { createLimb, type LimbBody } from '../limb';
import { toRagdollSegments } from './skeleton-ragdoll';
import { WORLD_UP } from '../math';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

/** how steeply its trunk rises for it to walk upright */
const UPRIGHT = 0.5;
/** where a limb starts, and whether that is a front one */
const ROOTS = /^(upperArm|thigh)/;

/** `standing` is a pose it stands in, facing `heading` */
export function toLimbBody(skeleton: readonly Segment[], standing: readonly SegmentPose[], heading: number): LimbBody {
  const segments = toRagdollSegments(skeleton, 'living');
  const limbs = skeleton.flatMap(({ id, definition: { name } }, root) => {
    if (!ROOTS.test(name)) return [];
    const chain = [root];
    for (let next = root; next >= 0; ) {
      // on along the leg, as far as it has joints of its own
      next = segments.findIndex((s, i) => s.parent === next && !s.isCarried && !chain.includes(i));
      if (next >= 0) chain.push(next);
    }
    return [createLimb(segments, chain, id.endsWith('Left') ? 1 : -1, name.startsWith('upperArm'))];
  });
  const chest = skeleton.findIndex((s) => s.id === 'chest');
  // the chest first, then the rest of the back
  const trunk = [chest, ...skeleton.flatMap((s, i) => (s.definition.part === 'trunk' && i !== chest ? [i] : []))];
  const hips = standing[skeleton.findIndex((s) => s.id === 'pelvis')]!.start;
  const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
  const isUpright = standing[chest]!.end.clone().sub(hips).normalize().y > UPRIGHT;
  // on two legs the back looks backward and the head is up
  const [back, head] = isUpright ? [forward.clone().negate(), WORLD_UP] : [WORLD_UP, forward];
  const across = new Vector3().crossVectors(back, head);
  const animal = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, back, head));
  return { segments, limbs, trunk, facing: standing[chest]!.orientation.clone().invert().multiply(animal) };
}
