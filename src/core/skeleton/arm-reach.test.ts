import { MathUtils, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { armChain, type ArmChain } from '../../bench/arm-bench';
import { placeArm, solveArm, type ArmAngles } from '../ik';

const ANIMALS = ['tiger', 'gecko', 'chimpanzee', 'humanoid'] as const;
/** shares of each joint range the sampled arms are bent to */
const SHARES = [0.3, 0.45, 0.6, 0.7];

const at = ([min, max]: readonly [number, number], share: number) => MathUtils.lerp(min, max, share);

/** an arm bent within its ranges, the blade at rest */
function sample({ bones }: ArmChain, share: number): ArmAngles {
  const [, upper, lower, hand] = bones;
  return {
    blade: [0, 0, 0],
    upper: [at(upper.ranges[0], share), at(upper.ranges[1], 1 - share), at(upper.ranges[2], share)],
    lower: [Math.min(-0.5, at(lower.ranges[0], share)), at(lower.ranges[1], share), 0],
    hand: [at(hand.ranges[0], 1 - share), 0, at(hand.ranges[2], share)],
  };
}

const expectInRange = ({ bones }: ArmChain, angles: ArmAngles) => {
  [angles.blade, angles.upper, angles.lower, angles.hand].forEach((own, bone) => own.forEach((angle, axis) => {
    const [min, max] = bones[bone]!.ranges[axis]!;
    expect(angle).toBeGreaterThan(min - 1e-6);
    expect(angle).toBeLessThan(max + 1e-6);
  }));
};

describe.each(ANIMALS)('an arm reaching a hand frame: %s', (animal) => {
  const arm = armChain(animal);
  const chest = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.7);
  const base = new Vector3(1, 2, 3);
  const length = arm.bones[1].length + arm.bones[2].length;

  it('lays the hand where it is wanted, turned as wanted', () => {
    for (const share of SHARES) {
      const posed = placeArm(chest, arm.bones, base, sample(arm, share));
      const pole = posed.elbow.clone().sub(posed.shoulder);
      const got = solveArm(chest, arm.bones, base, { wrist: posed.wrist, turn: posed.turn, pole });
      expect(got.excess).toBeLessThan(1e-6);
      expect(got.wrist.distanceTo(posed.wrist)).toBeLessThan(length * 1e-3);
      expect(got.turn.angleTo(posed.turn)).toBeLessThan(1e-3);
      expectInRange(arm, got.angles);
    }
  });

  it('gives way with the elbow where the side asked for takes a joint out of its range', () => {
    for (const share of SHARES) {
      const posed = placeArm(chest, arm.bones, base, sample(arm, share));
      const way = posed.wrist.clone().sub(posed.shoulder).normalize();
      const pole = posed.elbow.clone().sub(posed.shoulder).applyAxisAngle(way, Math.PI);
      const got = solveArm(chest, arm.bones, base, { wrist: posed.wrist, turn: posed.turn, pole });
      expect(got.wrist.distanceTo(posed.wrist)).toBeLessThan(length * 1e-3);
      expect(got.turn.angleTo(posed.turn)).toBeLessThan(1e-3);
      expectInRange(arm, got.angles);
    }
  });

  it('swings the shoulder blade, within its range, toward a hand out of reach', () => {
    const rest = placeArm(chest, arm.bones, base, sample(arm, 0.5));
    const wrist = rest.shoulder.clone().addScaledVector(rest.wrist.clone().sub(rest.shoulder).normalize(), length * 1.2);
    const got = solveArm(chest, arm.bones, base, { wrist, turn: rest.turn, pole: rest.elbow.clone().sub(rest.shoulder) });
    expect(got.shoulder.distanceTo(wrist)).toBeLessThan(rest.shoulder.distanceTo(wrist));
    expect(got.shoulder.distanceTo(base)).toBeCloseTo(arm.bones[0].length, 6);
    expectInRange(arm, got.angles);
  });

  it('keeps every joint in its range and says so where a frame cannot be had', () => {
    const posed = placeArm(chest, arm.bones, base, sample(arm, 0.5));
    // the hand turned back against its forearm
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0).applyQuaternion(posed.turn), Math.PI).multiply(posed.turn);
    const got = solveArm(chest, arm.bones, base, { wrist: posed.wrist, turn, pole: posed.elbow.clone().sub(posed.shoulder) });
    expect(got.excess).toBeGreaterThan(0.1);
    expectInRange(arm, got.angles);
  });
});
