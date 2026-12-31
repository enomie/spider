/**
 * A cat's paw as one surface from the ankle to the toe tips: four toes as swellings side by side, the pads flat below.
 * The claws are drawn on the toe tips by the skeleton. Left side only.
 */
import { Vector3 } from 'three';
import { zipRings, type HandNet } from './hand-net';
import type { BodyNetPoint, BoneWeights } from '../../shared/skeleton/body-net-types';
import type { Segment, SegmentPose } from '../../shared/skeleton/segment-types';

const TOES = 4;
/** faces across one toe */
const PER_TOE = 3;
/** thickness of the toe bone the paw below is measured on, meters */
const MEASURED_ON = 0.048;
/** how far up the leg the paw starts, meters */
export const PAW_START = 0.055;
/**
 * The paw ring by ring, from the toe joint: ahead, up, half width, height over and under, depth of the grooves between
 * the toes. The two rings up the leg are set on the leg itself.
 */
const RINGS = [
  [0.032, -0.006, 0.055, 0.037, 0.038, 0],
  [0.046, -0.008, 0.056, 0.033, 0.037, 0.2],
  [0.06, -0.014, 0.055, 0.033, 0.029, 0.65],
  [0.076, -0.022, 0.052, 0.029, 0.021, 0.8],
  [0.091, -0.028, 0.047, 0.017, 0.014, 0.85],
] as const;
/** the inner and the outer toe end this much sooner, meters */
const SHORTER = 0.009;

export function createPawNet(
  segments: readonly Segment[],
  poses: readonly SegmentPose[],
  ankle: readonly BodyNetPoint[],
  end: 'front' | 'hind',
): HandNet {
  const index = (name: string) => {
    const i = segments.findIndex((s) => s.id === `${name}Left`);
    if (i < 0) throw new Error(`paw net: no segment ${name}Left`);
    return i;
  };
  const toes = index(`${end}Toes`);
  const leg = segments[toes]!.parent;
  const digits = Array.from({ length: TOES }, (_, i) => [index(`${end}Digit${i + 1}`), index(`${end}Tips${i + 1}`)] as const);
  const scale = segments[toes]!.definition.thickness[0] / MEASURED_ON;
  const points: BodyNetPoint[] = [...ankle];
  const triangles: HandNet['triangles'] = [];
  const add = (at: Vector3, w: BoneWeights) => points.push({ p: [at.x, at.y, at.z], w }) - 1;

  const joint = poses[toes]!.start;
  const down = poses[leg]!.end.clone().sub(poses[leg]!.start).normalize();
  const ahead = poses[toes]!.end.clone().sub(poses[toes]!.start).normalize();
  /** toward the mirror plane, where a ring starts */
  const across = new Vector3(-1, 0, 0);

  /** points of a ring over the back of the paw; as many again, less the two sides, run back underneath */
  const over = TOES * PER_TOE + 1;
  const addRing = (center: Vector3, forward: Vector3, half: number, top: number, bottom: number, groove: number, isTip: boolean, weigh: (toe: number) => BoneWeights) => {
    const up = new Vector3().crossVectors(across, forward).normalize();
    const point = (u: number, isUnder: boolean) => {
      const x = ((u / (over - 1)) * 2 - 1) * half;
      const inToe = (u % PER_TOE) / PER_TOE;
      const toe = Math.min(TOES - 1, Math.floor(u / PER_TOE));
      const isSide = u === 0 || u === over - 1;
      const swell = inToe === 0 ? 1 - groove : 1;
      const height = isSide ? 0 : (isUnder ? -bottom : top) * swell * (u === 1 || u === over - 2 ? 0.85 : 1);
      // between two toes a point follows both
      const w = inToe === 0 && !isSide ? mix(weigh(toe - 1), weigh(toe)) : weigh(toe);
      const short = isTip ? SHORTER * scale * Math.max(0, Math.abs(x) / half - 0.4) * 1.7 : 0;
      return add(center.clone().addScaledVector(across, -x).addScaledVector(up, height).addScaledVector(forward, -short), w);
    };
    return [
      ...Array.from({ length: over }, (_, u) => point(u, false)),
      ...Array.from({ length: over - 2 }, (_, i) => point(over - 2 - i, true)),
    ];
  };

  const half = 0.046 * scale;
  const rings = [
    addRing(joint.clone().addScaledVector(down, -PAW_START * 0.7 * scale), down, half, 0.043 * scale, 0.043 * scale, 0, false, () => [[leg, 1]]),
    addRing(joint.clone(), down.clone().add(ahead).normalize(), 0.052 * scale, 0.048 * scale, 0.042 * scale, 0, false, () => [[leg, 0.5], [toes, 0.5]]),
    ...RINGS.map(([z, y, width, top, bottom, groove], r) => {
      const center = joint.clone().addScaledVector(ahead, z * scale);
      center.y += y * scale;
      const weigh = (toe: number): BoneWeights => {
        const [digit, tip] = digits[toe]!;
        if (r < 2) return [[toes, 1]];
        if (r === 2) return [[toes, 0.5], [digit, 0.5]];
        if (r === 3) return [[digit, 0.5], [tip, 0.5]];
        return [[tip, 1]];
      };
      return addRing(center, ahead, width * scale, top * scale, bottom * scale, groove, r === RINGS.length - 1, weigh);
    }),
  ];

  const up = new Vector3().crossVectors(across, down).normalize();
  zipRings(points, triangles, ankle.map((_, i) => i), rings[0]!, down, across, up, true);
  for (let r = 0; r + 1 < rings.length; r++) {
    const [from, to] = [rings[r]!, rings[r + 1]!];
    for (let k = 0; k < from.length; k++) {
      const next = (k + 1) % from.length;
      triangles.push([from[k]!, to[k]!, to[next]!], [from[k]!, to[next]!, from[next]!]);
    }
  }
  // the front is closed from the upper row to the lower one
  const front = rings.at(-1)!;
  const upper = (u: number) => front[u]!;
  const lower = (u: number) => front[u === 0 || u === over - 1 ? u : 2 * (over - 1) - u]!;
  for (let u = 0; u < over - 1; u++) {
    if (u > 0) triangles.push([upper(u + 1), upper(u), lower(u)]);
    if (u < over - 2) triangles.push([upper(u + 1), lower(u), lower(u + 1)]);
  }
  return { points, triangles };
}

/** half of each */
function mix(a: BoneWeights, b: BoneWeights): BoneWeights {
  const shared = new Map<number, number>();
  for (const [bone, share] of [...a, ...b]) shared.set(bone, (shared.get(bone) ?? 0) + share / 2);
  return [...shared].sort((x, y) => y[1] - x[1]).slice(0, 4);
}
