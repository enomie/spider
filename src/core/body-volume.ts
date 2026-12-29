/**
 * The body volume: a shape for everything a body is made of, the same alive and limp, for every body. Built from its
 * `LimbBody` segments, plus what is no segment: appendages that do not hang, wings and wing cases. Read by the
 * resolver, the penetration measure and the debug view.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { nodeThicknesses, type CreatureDefinition } from '../shared/creature-definition';
import { expandAppendages } from './appendage';
import type { CreaturePose } from './creature/types';
import { BACKWARD, describeCreature } from './creature-ragdoll';
import type { RagdollPose, RagdollSegment } from './ragdoll';

/** pieces a tapering segment is cut into, each as thick as the segment is in its middle */
const PIECES = 2;

export type PartKind = 'trunk' | 'leg' | 'appendage' | 'wing';

/**
 * One shape of the volume: a ball swept from `from` to `to` (a capsule), or with `half` an ellipsoid around `position`,
 * its half extents along the axes of `rotation`.
 */
export interface VolumePart {
  /** what it belongs to, as `leg 3` */
  name: string;
  kind: PartKind;
  /** which leg or appendage of the pose it is, else -1 */
  index: number;
  /** of a leg or appendage: which of its segments, from the mount */
  segment: number;
  from: Vector3;
  to: Vector3;
  radius: number;
  half?: Vector3;
  position: Vector3;
  rotation: Quaternion;
  /** how far it may sink without counting, meters: a foot presses into what it stands on */
  give: number;
  /** false for what is not there now, as a severed segment */
  isPresent: boolean;
}

const part = (name: string, kind: PartKind, index: number, segment: number, radius: number, half?: Vector3): VolumePart => ({
  name, kind, index, segment, radius, half,
  from: new Vector3(), to: new Vector3(), position: new Vector3(), rotation: new Quaternion(), give: 0, isPresent: true,
});

/** a tapering segment as capsules one after another */
function createRod(name: string, kind: PartKind, index: number, segment: number, [near, far]: readonly [number, number]) {
  const parts = Array.from({ length: PIECES }, (_, i) => part(name, kind, index, segment, MathUtils.lerp(near, far, (i + 0.5) / PIECES)));
  const along = new Vector3();
  const place = (from: Vector3, to: Vector3, isPresent = true): void => {
    along.subVectors(to, from);
    parts.forEach((piece, i) => {
      piece.isPresent = isPresent;
      piece.from.copy(from).addScaledVector(along, i / PIECES);
      piece.to.copy(from).addScaledVector(along, (i + 1) / PIECES);
      piece.position.addVectors(piece.from, piece.to).multiplyScalar(0.5);
    });
  };
  return { parts, place };
}

/** the parts of `LimbBody` segments; a segment with a box is a round body node, its y from one end to the other */
export function createSegmentVolume(
  segments: readonly RagdollSegment[],
  label: (i: number) => { name: string; kind: PartKind; index: number; segment: number },
) {
  const placers: ((pose: RagdollPose, isPresent: boolean) => void)[] = [];
  const parts = segments.flatMap(({ box, length, thickness }, i): VolumePart[] => {
    const { name, kind, index, segment } = label(i);
    if (box) {
      const half = new Vector3(box[0] / 2, length / 2, box[1] / 2);
      const node = part(name, kind, index, segment, Math.min(half.x, half.y, half.z), half);
      placers[i] = ({ start, end, orientation }) => {
        node.position.addVectors(start, end).multiplyScalar(0.5);
        node.rotation.copy(orientation);
      };
      return [node];
    }
    const rod = createRod(name, kind, index, segment, thickness);
    placers[i] = ({ start, end }, isPresent) => rod.place(start, end, isPresent);
    return rod.parts;
  });
  return { parts, place: (i: number, pose: RagdollPose, isPresent = true) => placers[i]!(pose, isPresent) };
}

/** The body volume of a creature; `update` puts it where the pose is. */
export function createCreatureVolume(definition: CreatureDefinition, pose: CreaturePose) {
  const { body, chains, legs, appendages } = describeCreature(definition, pose);
  const { segments } = body;
  const labels = segments.map((_, i) => ({ name: `node ${i}`, kind: 'trunk' as PartKind, index: -1, segment: i }));
  legs.forEach((indices, leg) => indices.forEach((i, segment) => (labels[i] = { name: `leg ${leg}`, kind: 'leg', index: leg, segment })));
  appendages.forEach((indices, a) =>
    indices?.forEach((i, segment) => (labels[i] = { name: `${chains[a]!.definition.tip} ${a}`, kind: 'appendage', index: a, segment })),
  );
  // what is left are the large tips, riding on the end of their arm
  const tips = segments.flatMap(({ isTip }, i) => (isTip ? [i] : []));
  const tipped = expandAppendages(definition).flatMap(({ definition: { tip } }, a) => (tip === 'pincer' || tip === 'stinger' || tip === 'blade' ? [a] : []));
  tips.forEach((i, t) => (labels[i] = { name: `tip ${tipped[t]}`, kind: 'appendage', index: tipped[t]!, segment: -1 }));
  const volume = createSegmentVolume(segments, (i) => labels[i]!);
  const parts = [...volume.parts];
  // the foot point lies on the surface and the last segment may rest along it, so that one may sink to its axis
  for (const piece of parts) {
    if (piece.kind === 'leg' && piece.segment === legs[piece.index]!.length - 1) piece.give = piece.radius;
  }
  const extras: ((of: CreaturePose) => void)[] = [];

  expandAppendages(definition).forEach((chain, a) => {
    if (appendages[a]) return;
    const thicknesses = nodeThicknesses(chain.definition);
    chain.segments.forEach((_, segment) => {
      const rod = createRod(`${chain.definition.tip} ${a}`, 'appendage', a, segment, [thicknesses[segment]!, thicknesses[segment + 1]!]);
      parts.push(...rod.parts);
      extras.push((of) => rod.place(of.appendages[a]!.points[segment]!, of.appendages[a]!.points[segment + 1]!));
    });
  });

  pose.wings.forEach((_, w) => {
    const { segments: bones, outline } = definition.wings![Math.floor(w / 2)]!;
    // the leading edge, then around the outline and back to the mount
    const edge = bones.map((_, i) => [i, i + 1] as const);
    const around = [bones.length, ...outline.map((_, i) => bones.length + 1 + i), 0];
    for (let i = 1; i < around.length; i++) edge.push([around[i - 1]!, around[i]!]);
    edge.forEach(([a, b], segment) => {
      const radius = bones[Math.min(segment, bones.length - 1)]!.thickness * (segment < bones.length ? 1 : 0.5);
      const rod = createRod(`wing ${w}`, 'wing', w, segment, [radius, radius]);
      parts.push(...rod.parts);
      extras.push((of) => rod.place(of.wings[w]!.points[a]!, of.wings[w]!.points[b]!));
    });
  });

  pose.wingCases.forEach((_, c) => {
    const { size: [width, height, length] } = definition.wingCases![Math.floor(c / 2)]!;
    const half = new Vector3(width / 2, height / 2, length / 2);
    const shell = part(`wing case ${c}`, 'trunk', -1, c, Math.min(half.x, half.y, half.z), half);
    parts.push(shell);
    const middle = new Vector3();
    extras.push((of) => {
      const { position, orientation } = of.wingCases[c]!;
      // from its front inner corner outward, up and back
      shell.position.copy(middle.set(c % 2 === 0 ? half.x : -half.x, half.y, -half.z).applyQuaternion(orientation)).add(position);
      shell.rotation.copy(orientation);
    });
  });

  // where each segment of the limb body lies in a pose; kept, so a tick allocates nothing
  const lying = { start: new Vector3(), end: new Vector3(), orientation: new Quaternion() };
  const along = new Vector3();
  const placers = segments.map(({ length }, i) => {
    const { kind, index, segment } = labels[i]!;
    if (kind === 'trunk') {
      return (of: CreaturePose): void => {
        lying.orientation.copy(of.bodyOrientations[i]!).multiply(BACKWARD);
        along.set(0, length / 2, 0).applyQuaternion(lying.orientation);
        lying.start.subVectors(of.bodyNodes[i]!, along);
        lying.end.addVectors(of.bodyNodes[i]!, along);
        volume.place(i, lying);
      };
    }
    if (segment < 0) {
      return (of: CreaturePose): void => {
        const { points } = of.appendages[index]!;
        lying.start.copy(points.at(-1)!);
        lying.end.subVectors(lying.start, points.at(-2)!).setLength(length).add(lying.start);
        volume.place(i, lying);
      };
    }
    return (of: CreaturePose): void => {
      const limb = kind === 'leg' ? of.legs[index]! : null;
      const points = limb ? limb.points : of.appendages[index]!.points;
      lying.start.copy(points[segment]!);
      lying.end.copy(points[segment + 1]!);
      volume.place(i, lying, !limb || segment < limb.segmentCount);
    };
  });
  /** the placers of each leg, to move one alone */
  const ofLeg = legs.map((indices) => indices.map((i) => placers[i]!));

  const update = (of: CreaturePose): void => {
    for (const place of placers) place(of);
    for (const place of extras) place(of);
  };
  update(pose);
  return {
    parts,
    update,
    /** puts only the parts of one leg where the pose has it */
    updateLeg(of: CreaturePose, leg: number): void {
      for (const place of ofLeg[leg]!) place(of);
    },
  };
}
