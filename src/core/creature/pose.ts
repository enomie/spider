import { MathUtils, Quaternion, Vector3 } from 'three';
import type { CreaturePose, LegPose } from './types';

export const createPose = (
  bodyCount: number,
  legs: readonly LegPose[],
  segmentCounts: readonly number[],
  wings: readonly { points: readonly Vector3[]; samples: readonly (readonly Vector3[])[] }[],
  caseCount: number,
): CreaturePose => ({
  wingCases: Array.from({ length: caseCount }, () => ({ position: new Vector3(), orientation: new Quaternion() })),
  wings: wings.map(({ points, samples }) => ({
    points: points.map((point) => point.clone()),
    samples: samples.map((sample) => sample.map((point) => point.clone())),
    blur: 0,
  })),
  appendages: segmentCounts.map((count) => ({ points: Array.from({ length: count + 1 }, () => new Vector3()) })),
  orientation: new Quaternion(),
  bodyNodes: Array.from({ length: bodyCount }, () => new Vector3()),
  bodyOrientations: Array.from({ length: bodyCount }, () => new Quaternion()),
  legs: legs.map((leg) => ({
    ...leg,
    foot: leg.foot.clone(),
    points: leg.points.map((point) => point.clone()),
  })),
});

/** Writes the blend of two poses into `out`. */
export function blendPose(out: CreaturePose, from: CreaturePose, to: CreaturePose, t: number): void {
  out.orientation.slerpQuaternions(from.orientation, to.orientation, t);
  out.bodyNodes.forEach((node, i) => node.lerpVectors(from.bodyNodes[i]!, to.bodyNodes[i]!, t));
  out.bodyOrientations.forEach((q, i) => q.slerpQuaternions(from.bodyOrientations[i]!, to.bodyOrientations[i]!, t));
  out.appendages.forEach(({ points }, i) =>
    points.forEach((point, j) => point.lerpVectors(from.appendages[i]!.points[j]!, to.appendages[i]!.points[j]!, t)),
  );
  out.wingCases.forEach(({ position, orientation }, i) => {
    position.lerpVectors(from.wingCases[i]!.position, to.wingCases[i]!.position, t);
    orientation.slerpQuaternions(from.wingCases[i]!.orientation, to.wingCases[i]!.orientation, t);
  });
  out.wings.forEach((wing, i) => {
    const a = from.wings[i]!;
    const b = to.wings[i]!;
    wing.blur = MathUtils.lerp(a.blur, b.blur, t);
    wing.points.forEach((point, j) => point.lerpVectors(a.points[j]!, b.points[j]!, t));
    wing.samples.forEach((sample, k) => sample.forEach((point, j) => point.lerpVectors(a.samples[k]![j]!, b.samples[k]![j]!, t)));
  });
  out.legs.forEach((leg, i) => {
    const a = from.legs[i]!;
    const b = to.legs[i]!;
    // a blend that still contains part of a swing counts as swinging
    leg.isSwinging = a.isSwinging || b.isSwinging;
    leg.segmentCount = b.segmentCount;
    leg.foot.lerpVectors(a.foot, b.foot, t);
    leg.points.forEach((point, j) => point.lerpVectors(a.points[j]!, b.points[j]!, t));
  });
}

export function copyPose(out: CreaturePose, from: CreaturePose): void {
  blendPose(out, from, from, 0);
}
