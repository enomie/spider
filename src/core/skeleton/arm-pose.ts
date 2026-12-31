/**
 * The arms of a skeleton, shoulder blade to digits. Where a hand is to be comes from its source: the ground, or free:
 * hanging, swinging, styled and leaping; see `docs/HANDS_AND_WEAPONS.md`.
 */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { steepness } from './footwork';
import { createGroundContact, createLimbLayer, type LimbOptions, type LimbTarget } from './limb-pose';
import { lay } from './limbs';
import { createArmTravel } from './arm-travel';
import { NAMES, type Paw } from './rig';
import type { SegmentPose } from '../../shared/skeleton/segment-types';

/** furthest an arm stretches, share of its two upper bones */
const REACH = 0.99;
/** that share below which a forepaw starts to lie down while climbing, and at which it lies flat */
const FOLDING = [0.7, 0.35] as const;

export function createArmPose(options: LimbOptions) {
  const { segments, anatomy, body, grasps, surface } = options;
  const { forward, up } = body;
  const ground = createGroundContact(options);
  const limb = createLimbLayer(options);
  const known = new Map<number, number[]>();
  /** all that hangs on bone `root`, parents before their children */
  const hanging = (root: number): number[] => {
    let below = known.get(root);
    if (!below) {
      const found = new Set([root]);
      segments.forEach(({ parent }, i) => found.has(parent) && found.add(i));
      found.delete(root);
      known.set(root, (below = [...found]));
    }
    return below;
  };

  /** the ground as a source: the hand of a planted or swinging forepaw */
  const handOnGround = (paw: Paw, shoulder: Vector3): LimbTarget => {
    const [first, second, last] = [paw.chain.upper, paw.chain.lower, paw.chain.meta].map((bone) => segments[bone]!.definition.length) as [number, number, number];
    // climbing, a hand that would bring its wrist to the shoulder lies along the surface instead, its heel behind the
    // fingers: standing out as on a floor, the arm would whip around the shoulder
    const surfaceUp = grasps[NAMES.indexOf(paw.name)]!.normal;
    const behind = forward.clone().addScaledVector(surfaceUp, -forward.dot(surfaceUp)).normalize().multiplyScalar(-last);
    // wrist stands over the toes as at rest, unless the arm cannot reach that far
    const stands = ground.stands(paw);
    const folded = 1 - MathUtils.smoothstep(stands.clone().add(paw.point).distanceTo(shoulder) / (first + second), FOLDING[1], FOLDING[0]);
    const wrist = stands.lerp(behind, steepness(up) * folded).setLength(last).add(paw.point);
    const digits = ground.ahead(paw);
    ground.turnOut(paw, digits);
    return {
      place: paw.point,
      wrist,
      reach: REACH,
      pole: (within) => ground.pole(paw, shoulder, within),
      digits: ground.curl(paw, digits),
    };
  };

  /** free as a source: the hand where the standing shape `posed`, with what the arm does, has it */
  const handFree = (posed: readonly SegmentPose[], paw: Paw): LimbTarget => {
    const { upper, meta, toes } = paw.chain;
    const shoulder = posed[upper]!.start;
    const elbow = posed[upper]!.end.clone().sub(shoulder);
    return {
      place: posed[toes]!.start.clone(),
      wrist: posed[meta]!.start.clone(),
      reach: 1,
      isExact: true,
      pole: () => elbow,
      digits: posed[toes]!.end.clone().sub(posed[toes]!.start).normalize(),
    };
  };

  /** how far the hand of `paw` as `posed` has it would reach under the floor */
  const sunk = (posed: readonly SegmentPose[], { chain }: Paw): number => Math.max(0, ...[chain.meta, ...hanging(chain.meta)].map((i) => {
    const { end } = posed[i]!;
    const floor = surface.groundBelow(end, segments[chain.upper]!.definition.length);
    return floor === null ? 0 : floor + segments[i]!.definition.thickness[1] - end.y;
  }));

  /** moves bone `root` and all that hangs on it */
  const shift = (posed: SegmentPose[], root: number, by: Vector3): void => {
    for (const i of [root, ...hanging(root)]) {
      const { start, end, orientation } = posed[i]!;
      posed[i] = { start: start.clone().add(by), end: end.clone().add(by), orientation };
    }
  };

  /** carries what hangs on the hand along from where it was laid before */
  const carry = (posed: SegmentPose[], meta: number, was: readonly SegmentPose[]): void => {
    for (const i of hanging(meta)) {
      const { parent } = segments[i]!;
      const turn = posed[parent]!.orientation.clone().multiply(was[parent]!.orientation.clone().invert());
      const move = (point: Vector3) => point.clone().sub(was[parent]!.start).applyQuaternion(turn).add(posed[parent]!.start);
      // the toes are laid by the solve already, only their turn about themselves is left as it was
      if (parent === meta && was[i]!.start.distanceTo(was[parent]!.end) < 1e-9) continue;
      posed[i] = { start: move(was[i]!.start), end: move(was[i]!.end), orientation: new Quaternion().multiplyQuaternions(turn, was[i]!.orientation) };
    }
  };

  const travel = createArmTravel(segments, anatomy, hanging, sunk);
  /** the pose as it was last drawn */
  let drawn: SegmentPose[] | null = null;
  /** the arms that are free in this pose */
  const freed = new Set<Paw['name']>();
  /** of each arm, whether it was free in the pose before */
  const wasFree = new Map<Paw['name'], boolean>();

  return {
    /**
     * Takes arms their source has laid in `posed` on by `seconds`: after a change of source the hand travels there.
     */
    settle(posed: SegmentPose[], paws: readonly Paw[], seconds: number): void {
      for (const paw of paws) {
        if (!paw.isFront) continue;
        const isFree = freed.has(paw.name);
        const isChanged = (wasFree.get(paw.name) ?? isFree) !== isFree;
        wasFree.set(paw.name, isFree);
        if (travel(posed, paw, isChanged, seconds)) limb.remember(posed, paw);
      }
      drawn = [...posed];
    },
    /** lays the arms of `posed` by the ground */
    onGround(posed: SegmentPose[], paws: readonly Paw[], elapsed: number): void {
      for (const paw of paws) {
        if (!paw.isFront) continue;
        const { blade, upper } = paw.chain;
        // the shoulder blade swings toward the hand without stretching
        if (blade !== undefined) {
          const { start: withers, end } = posed[blade]!;
          const tip = posed[upper]!.start.clone().lerp(paw.point, 0.1).sub(withers).setLength(withers.distanceTo(end)).add(withers);
          posed[blade] = lay(posed[blade]!, withers, tip);
        }
        const shoulder = blade === undefined ? posed[upper]!.start : posed[blade]!.end;
        limb.lay(posed, paw, shoulder, handOnGround(paw, shoulder), elapsed);
      }
    },
    /**
     * Lays in `posed` the arms that are free, from the shape `shape` has them in. On the way up or down (`isRisen`
     * false) only one whose hand, so hanging, is clear of the floor, the others staying with the ground; risen, the hand
     * that would reach into the floor stays on it, the elbow giving way.
     */
    free(posed: SegmentPose[], shape: readonly SegmentPose[], paws: readonly Paw[], isRisen: boolean, elapsed: number): void {
      freed.clear();
      for (const paw of paws) {
        if (!paw.isFront || !shape.length) continue;
        const lift = sunk(shape, paw);
        if (lift > 0 && !isRisen) continue;
        const { blade, upper, meta } = paw.chain;
        for (const i of [blade, upper, ...hanging(upper)]) if (i !== undefined) posed[i] = shape[i]!;
        // the shoulder where every source has it, at the end of its blade
        if (blade !== undefined) shift(posed, upper, posed[blade]!.end.clone().sub(posed[upper]!.start));
        const was = [...posed];
        // its bones swing on from where they were drawn, not from where the ground would have had them
        if (drawn) limb.remember(drawn, paw);
        const target = handFree(was, paw);
        for (const point of [target.wrist, target.place]) point.y += lift;
        limb.lay(posed, paw, posed[upper]!.start, target, elapsed);
        carry(posed, meta, was);
        freed.add(paw.name);
      }
    },
  };
}
