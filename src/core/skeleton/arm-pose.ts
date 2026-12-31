/**
 * The arms of a skeleton, shoulder blade to digits. Where a hand is to be comes from its source; so far that is the
 * ground, see `docs/HANDS_AND_WEAPONS.md`.
 */
import { MathUtils, Vector3 } from 'three';
import { steepness } from './footwork';
import { createGroundContact, createLimbLayer, type LimbOptions, type LimbTarget } from './limb-pose';
import { lay } from './limbs';
import { armsHung } from './reared';
import { NAMES, type Paw } from './rig';
import type { SegmentPose } from '../../shared/skeleton/segment-types';

/** furthest an arm stretches, share of its two upper bones */
const REACH = 0.99;
/** that share below which a forepaw starts to lie down while climbing, and at which it lies flat */
const FOLDING = [0.7, 0.35] as const;

export function createArmPose(options: LimbOptions) {
  const { segments, body, state, grasps } = options;
  const { forward, up } = body;
  const ground = createGroundContact(options);
  const layLimb = createLimbLayer(options);

  /** the ground as a source: the hand of a planted or swinging forepaw */
  const handOnGround = (paw: Paw, shoulder: Vector3): LimbTarget => {
    const [first, second, last] = [paw.chain.upper, paw.chain.lower, paw.chain.meta].map((bone) => segments[bone]!.definition.length) as [number, number, number];
    // climbing, a hand that would bring its wrist to the shoulder lies along the surface instead, its heel behind the
    // fingers: standing out as on a floor, the arm would whip around the shoulder
    const surfaceUp = grasps[NAMES.indexOf(paw.name)]!.normal;
    const behind = forward.clone().addScaledVector(surfaceUp, -forward.dot(surfaceUp)).normalize().multiplyScalar(-last);
    // wrist stands over the toes as at rest, unless the arm cannot reach that far
    const stands = ground.stands(paw);
    // the hand of a hanging arm is in line with it, fingers below the wrist
    if (state.upright > 0) {
      const hung = armsHung(state.upright);
      stands.setLength(1).lerp(shoulder.clone().sub(paw.point).normalize(), hung);
    }
    const folded = 1 - MathUtils.smoothstep(stands.clone().add(paw.point).distanceTo(shoulder) / (first + second), FOLDING[1], FOLDING[0]);
    const wrist = stands.lerp(behind, steepness(up) * folded).setLength(last).add(paw.point);
    const digits = ground.ahead(paw);
    ground.turnOut(paw, digits);
    // a hand off the ground hangs
    digits.addScaledVector(up, -2 * state.upright).normalize();
    return {
      place: paw.point,
      wrist,
      reach: REACH,
      pole: (within) => ground.pole(paw, shoulder, within),
      digits: ground.curl(paw, digits),
    };
  };

  /** lays the arms of `posed` */
  return (posed: SegmentPose[], paws: readonly Paw[], elapsed: number): void => {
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
      layLimb(posed, paw, shoulder, handOnGround(paw, shoulder), elapsed);
    }
  };
}
