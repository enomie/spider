/**
 * Pins down what the tiger ragdoll relies on in Rapier. Ball joint ranges and motors are only reachable through the
 * internal joint set, so an update of Rapier that changes it has to fail here.
 */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { RADIANS } from '../math';

const AXES = () => [RAPIER.JointAxis.AngX, RAPIER.JointAxis.AngY, RAPIER.JointAxis.AngZ];
/** range per axis; segments lie along y, so y is the twist */
const RANGES = [[-40, 70], [-20, 20], [-30, 30]].map(([min, max]) => [min! * RADIANS, max! * RADIANS] as const);
const MOTOR_STIFFNESS = 2000;
const MOTOR_DAMPING = 100;
const SPINS = [[8, 0, 0], [-8, 0, 0], [0, 0, 8], [0, 8, 0], [6, 6, 6], [-6, 3, -6]] as const;
const ORIGIN = { x: 0, y: 0, z: 0 };

type Method = 'free' | 'ranged' | 'ranged and driven';

interface RawJointSet {
  jointSetLimits(handle: number, axis: number, min: number, max: number): void;
  jointConfigureMotorPosition(handle: number, axis: number, target: number, stiffness: number, damping: number): void;
}
const getRawSet = (joint: RAPIER.ImpulseJoint) => (joint as unknown as { rawSet: RawJointSet }).rawSet;

/** rotation of the child against the parent as [swing x, twist, swing z] */
function measureAngles(parent: RAPIER.RigidBody, child: RAPIER.RigidBody): number[] {
  const toQuaternion = ({ x, y, z, w }: RAPIER.Rotation) => new Quaternion(x, y, z, w);
  const relative = toQuaternion(parent.rotation()).invert().multiply(toQuaternion(child.rotation()));
  if (relative.w < 0) relative.set(-relative.x, -relative.y, -relative.z, -relative.w);
  const twist = new Quaternion(0, relative.y, 0, relative.w).normalize();
  const swing = relative.multiply(twist.clone().invert());
  const length = Math.hypot(swing.x, swing.z);
  const scale = length > 1e-9 ? (2 * Math.atan2(length, swing.w)) / length : 2;
  return [swing.x * scale, 2 * Math.atan2(twist.y, twist.w), swing.z * scale];
}

/** how far the joint is outside its ranges, in degrees */
const measureExcess = (parent: RAPIER.RigidBody, child: RAPIER.RigidBody) =>
  Math.max(0, ...measureAngles(parent, child).map((angle, i) => Math.max(RANGES[i]![0] - angle, angle - RANGES[i]![1]))) /
  RADIANS;

/** lets a motor act on every axis that has left its range */
function drive(joint: RAPIER.ImpulseJoint, parent: RAPIER.RigidBody, child: RAPIER.RigidBody): void {
  const angles = measureAngles(parent, child);
  AXES().forEach((axis, i) => {
    const target = Math.min(RANGES[i]![1], Math.max(RANGES[i]![0], angles[i]!));
    const isOutside = target !== angles[i];
    getRawSet(joint).jointConfigureMotorPosition(
      joint.handle,
      axis,
      isOutside ? target : 0,
      isOutside ? MOTOR_STIFFNESS : 0,
      isOutside ? MOTOR_DAMPING : 0,
    );
  });
}

/** swings one segment on a fixed root in several directions and returns the largest excess */
function swingBallJoint(method: Method): number {
  let worst = 0;
  for (const spin of SPINS) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const root = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 3, 0));
    const segment = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 2.75, 0).setAngularDamping(1),
    );
    world.createCollider(RAPIER.ColliderDesc.capsule(0.17, 0.08).setMass(6), segment);
    const joint = world.createImpulseJoint(
      RAPIER.JointData.spherical(ORIGIN, { x: 0, y: 0.25, z: 0 }),
      root,
      segment,
      true,
    );
    if (method !== 'free') {
      AXES().forEach((axis, i) => getRawSet(joint).jointSetLimits(joint.handle, axis, ...RANGES[i]!));
    }
    segment.setAngvel(new Vector3(...spin), true);
    segment.setLinvel({ x: spin[2] * 0.25, y: 0, z: -spin[0] * 0.25 }, true);
    for (let tick = 0; tick < 240; tick++) {
      if (method === 'ranged and driven') drive(joint, root, segment);
      world.step();
      worst = Math.max(worst, measureExcess(root, segment));
    }
    world.free();
  }
  return worst;
}

describe('ball joints in Rapier', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('leaves its range without one', () => {
    expect(swingBallJoint('free')).toBeGreaterThan(90);
  });

  it('keeps a range set through the internal joint set', () => {
    expect(swingBallJoint('ranged')).toBeLessThan(12);
  });

  it('keeps a range closely with a motor on top', () => {
    expect(swingBallJoint('ranged and driven')).toBeLessThan(5);
  });

  it('keeps the range of a lower jaw through the public API', () => {
    const open = 50 * RADIANS;
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const skull = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const jaw = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -0.09, 0.02));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.08, 0.04, 0.13).setMass(1.5), jaw);
    const data = RAPIER.JointData.revolute(
      { x: 0, y: -0.045, z: -0.12 },
      { x: 0, y: 0.045, z: -0.14 },
      { x: 1, y: 0, z: 0 },
    );
    const joint = world.createImpulseJoint(data, skull, jaw, true);
    if (!(joint instanceof RAPIER.RevoluteImpulseJoint)) throw new Error('not a revolute joint');
    joint.setLimits(0, open);
    joint.setContactsEnabled(false);
    jaw.setAngvel({ x: 10, y: 0, z: 0 }, true);
    let worst = 0;
    for (let tick = 0; tick < 240; tick++) {
      world.step();
      const angle = 2 * Math.atan2(jaw.rotation().x, jaw.rotation().w);
      worst = Math.max(worst, -angle, angle - open);
    }
    world.free();
    expect(worst / RADIANS).toBeLessThan(8);
  });
});
