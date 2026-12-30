/**
 * A creature gone limp: one Rapier body per segment, one joint to its parent, started from the pose and the speed it had.
 * It knows no creature, each hands it its segments. Angles turn about the child's own axes, counted from the rest frame:
 * bend (x), twist (y, along the segment), side (z). Joint ranges rest on internal Rapier calls, see
 * `skeleton/ball-joint.test.ts`.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { MAX_FRAME } from '../shared/constants';
import { WORLD_UP } from './math';

type Range = readonly [min: number, max: number];

export interface RagdollPose {
  start: Vector3;
  end: Vector3;
  orientation: Quaternion;
}

export interface RagdollSegment {
  /** index of the parent, -1 for the root; parents come first */
  parent: number;
  /** rides rigidly on its parent */
  isCarried?: boolean;
  /** a point sticking out past the end of a limb: the joints that carry it are not turned back by hand */
  isTip?: boolean;
  length: number;
  /** radius at the joint and at the far end */
  thickness: readonly [number, number];
  /** kilograms */
  mass: number;
  /** Rapier collision groups; left out: ragdoll colliders do not meet each other */
  groups?: number;
  /** full extents across the segment (x, z) of a box collider; left out: a capsule */
  box?: readonly [number, number];
  /** how it turns against its parent at all angles zero */
  frame: Quaternion;
  /** radians; a hinge only bends */
  joint: { isHinge: boolean; bend: Range; twist: Range; side: Range };
  /** the wider ranges it has once its muscles work; left out: those of `joint` */
  working?: { bend: Range; twist: Range; side: Range };
}

/** radians a hinge may give beyond its range before it is turned back by hand, and the share of the rest per tick */
const SLACK = 0.1;
const CORRECTION = 0.2;
/** simulated step, seconds: ball joints need smaller ones than the game */
const TICK = 1 / 240;
const SOLVER_ITERATIONS = 12;
/**
 * and of one whose muscles work: a body is a hundred times as heavy as a segment of its legs, and with few iterations
 * the motors pass almost none of their force through such a chain to the ground
 */
const DRIVEN_ITERATIONS = 60;
/** seconds over which a joint that starts outside its range is brought into it, without a jerk */
const TIGHTEN = 0.6;
/** motor of a ball joint axis that has left its range */
const STIFFNESS = 2000;
/** radians from its aim at which a muscle gives all it has, and its damping against that stiffness */
const [FULL_PULL, MUSCLE_DAMPING] = [0.3, 0.1];
const DAMPING = 100;
/** how round a box collider is, share of its smallest half extent */
const ROUNDNESS = 0.8;
const DAMPING_LINEAR = 0.15;
const DAMPING_ANGULAR = 2;
const FRICTION = 0.9;
/** fastest a segment starts off, meters and radians per second */
const MOST_SPEED = 25;
const MOST_SPIN = 20;
/** collision group of all ragdoll colliders, which do not meet each other */
const GROUP = 0x0002;
const GROUPS = (GROUP << 16) | (0xffff & ~GROUP);
const ORIGIN = { x: 0, y: 0, z: 0 };

interface RawJointSet {
  jointSetLimits(handle: number, axis: number, min: number, max: number): void;
  jointConfigureMotorModel(handle: number, axis: number, model: number): void;
  jointConfigureMotorPosition(handle: number, axis: number, target: number, stiffness: number, damping: number): void;
  jointSetMotorMaxForce(handle: number, axis: number, force: number): void;
}

const toVector = ({ x, y, z }: RAPIER.Vector) => new Vector3(x, y, z);
const toQuaternion = ({ x, y, z, w }: RAPIER.Rotation) => new Quaternion(x, y, z, w);

/** angles of a turn as [bend, twist, side], radians: the twist about the segment apart from its swing */
export function measureTurn(turn: Quaternion): [number, number, number] {
  const q = turn.w < 0 ? new Quaternion(-turn.x, -turn.y, -turn.z, -turn.w) : turn.clone();
  const twist = new Quaternion(0, q.y, 0, q.w).normalize();
  const swing = q.multiply(twist.clone().invert());
  const length = Math.hypot(swing.x, swing.z);
  const scale = length > 1e-9 ? (2 * Math.atan2(length, swing.w)) / length : 2;
  return [swing.x * scale, 2 * Math.atan2(twist.y, twist.w), swing.z * scale];
}

export interface RagdollOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  segments: readonly RagdollSegment[];
  /** where every segment is now */
  poses: readonly RagdollPose[];
  /** where each was `dt` seconds ago: gives the speed it goes limp with */
  before?: readonly RagdollPose[];
  dt?: number;
  /** size of the creature against a big one, for the tolerances of the physics */
  scale?: number;
}

export function createRagdoll({ rapier, world, segments, poses, before, dt = 0, scale = 1 }: RagdollOptions) {
  const axes = [rapier.JointAxis.AngX, rapier.JointAxis.AngY, rapier.JointAxis.AngZ];
  const bodies: RAPIER.RigidBody[] = [];
  /** of each segment: the body it rides on, and its place in that body */
  const rides: { body: RAPIER.RigidBody; start: Vector3; orientation: Quaternion }[] = [];
  const joints: { joint: RAPIER.ImpulseJoint; child: number; isHinge: boolean; ranges: Range[]; start: number[] }[] = [];

  /** a trunk is round across: over an edge it would have to lift its whole weight to roll */
  const roundedBox = (x: number, y: number, z: number): RAPIER.ColliderDesc => {
    const round = ROUNDNESS * Math.min(x, y, z);
    return rapier.ColliderDesc.roundCuboid(x - round, y - round, z - round, round);
  };

  const measureSpeed = (index: number) => {
    const linear = new Vector3();
    const angular = new Vector3();
    const last = before?.[index];
    if (!last || dt <= 0) return { linear, angular };
    const now = poses[index]!;
    linear.addVectors(now.start, now.end).sub(last.start).sub(last.end).divideScalar(2 * dt);
    const turn = now.orientation.clone().multiply(last.orientation.clone().invert());
    if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
    const sine = Math.hypot(turn.x, turn.y, turn.z);
    if (sine > 1e-9) angular.set(turn.x, turn.y, turn.z).multiplyScalar((2 * Math.atan2(sine, turn.w)) / sine / dt);
    return { linear: linear.clampLength(0, MOST_SPEED), angular: angular.clampLength(0, MOST_SPIN) };
  };

  segments.forEach((segment, i) => {
    const { start, orientation } = poses[i]!;
    const isCarried = segment.isCarried === true && segment.parent >= 0;
    let ride: (typeof rides)[number];
    if (isCarried) {
      const carrier = rides[segment.parent]!;
      const { body } = carrier;
      const back = toQuaternion(body.rotation()).invert();
      ride = {
        body,
        start: start.clone().sub(toVector(body.translation())).applyQuaternion(back),
        orientation: back.multiply(orientation),
      };
    } else {
      const { linear, angular } = measureSpeed(i);
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(start.x, start.y, start.z)
          .setRotation(orientation)
          .setLinvel(linear.x, linear.y, linear.z)
          .setAngvel(angular)
          .setLinearDamping(DAMPING_LINEAR)
          .setAngularDamping(DAMPING_ANGULAR)
          .setCcdEnabled(true),
      );
      bodies.push(body);
      ride = { body, start: new Vector3(), orientation: new Quaternion() };
    }
    rides.push(ride);

    const radius = (segment.thickness[0] + segment.thickness[1]) / 2;
    const middle = new Vector3(0, segment.length / 2, 0).applyQuaternion(ride.orientation).add(ride.start);
    const shape = segment.box
      ? roundedBox(segment.box[0] / 2, segment.length / 2, segment.box[1] / 2)
      : rapier.ColliderDesc.capsule(Math.max(0.001, segment.length / 2 - radius), radius);
    world.createCollider(
      shape
        .setTranslation(middle.x, middle.y, middle.z)
        .setRotation(ride.orientation)
        .setMass(segment.mass)
        .setFriction(FRICTION)
        .setCollisionGroups(segment.groups ?? GROUPS),
      ride.body,
    );
    if (isCarried || segment.parent < 0) return;

    const parent = rides[segment.parent]!;
    const anchor = start.clone().sub(toVector(parent.body.translation())).applyQuaternion(toQuaternion(parent.body.rotation()).invert());
    const { bend, twist, side } = segment.joint;
    // zero angles lie where the child's rest frame is, seen from the parent's body
    const frame = parent.orientation.clone().multiply(segment.frame);
    const seen = toQuaternion(parent.body.rotation()).multiply(frame).invert().multiply(toQuaternion(ride.body.rotation()));
    const angles = measureTurn(seen);
    // Rapier cannot hold one axis of a ball joint at zero while the two others turn far, as a forearm's do: such a joint
    // bends as a hinge and keeps the twist it has
    const isTwistKept = !segment.joint.isHinge && side[0] === 0 && side[1] === 0 && twist[0] !== twist[1];
    const isHinge = segment.joint.isHinge || isTwistKept;
    const kept = new Quaternion().setFromAxisAngle(WORLD_UP, isTwistKept ? MathUtils.clamp(angles[1], ...twist) : 0);
    const data = isHinge ? rapier.JointData.revolute(anchor, ORIGIN, { x: 1, y: 0, z: 0 }) : rapier.JointData.spherical(anchor, ORIGIN);
    const joint = world.createImpulseJoint(data, parent.body, ride.body, true);
    joint.setFrameX1(frame);
    joint.setFrameX2(kept.invert());
    joint.setContactsEnabled(false);
    const ranges: Range[] = isTwistKept ? [bend, [0, 0], side] : [bend, twist, side];
    joints.push({ joint, child: i, isHinge, ranges, start: isTwistKept ? [angles[0], 0, 0] : angles });
  });

  /** how each joint is turned now, radians */
  const turnOf = ({ joint, child }: (typeof joints)[number]) => {
    const frame = toQuaternion(joint.body1().rotation()).multiply(toQuaternion(joint.frameX1()));
    const seen = toQuaternion(rides[child]!.body.rotation()).multiply(toQuaternion(joint.frameX2()));
    return measureTurn(frame.invert().multiply(seen));
  };

  let age = 0;
  /** what the muscles of ball joints aim at, by the segment they move */
  const aims = new Map<number, { angles: readonly number[]; strength: number; damping: number }>();
  /** the most a muscle gives, newton meters, as last driven */
  let torque = 0;
  const holdRanges = (): void => {
    const left = 1 - MathUtils.smoothstep(age, 0, TIGHTEN);
    for (const held of joints) {
      const { joint, isHinge, ranges, start } = held;
      // widened by what it was beyond the range when it went limp, closing up
      const limits = ranges.map(([min, max], i): Range => [min + Math.min(0, start[i]! - min) * left, max + Math.max(0, start[i]! - max) * left]);
      if (isHinge) {
        if (joint instanceof rapier.RevoluteImpulseJoint) joint.setLimits(limits[0]![0], limits[0]![1]);
        continue;
      }
      const raw = (joint as unknown as { rawSet: RawJointSet }).rawSet;
      const angles = turnOf(held);
      axes.forEach((axis, i) => {
        const [min, max] = limits[i]!;
        const target = MathUtils.clamp(angles[i]!, min, max);
        const isOutside = target !== angles[i];
        const aim = isOutside ? undefined : aims.get(held.child);
        raw.jointSetLimits(joint.handle, axis, min, max);
        raw.jointConfigureMotorModel(joint.handle, axis, rapier.MotorModel.ForceBased);
        raw.jointConfigureMotorPosition(
          joint.handle,
          axis,
          aim ? MathUtils.clamp(aim.angles[i]!, min, max) : isOutside ? target : 0,
          aim ? aim.strength : isOutside ? STIFFNESS : 0,
          aim ? aim.damping : isOutside ? DAMPING : 0,
        );
        // a joint outside its range is brought back as hard as it takes
        raw.jointSetMotorMaxForce(joint.handle, axis, aim ? torque : Number.MAX_VALUE);
      });
    }
  };

  /** the bodies hanging on the body of a joint's child, itself included */
  const hanging = joints.map(({ child }) => {
    const below = new Set([child]);
    segments.forEach(({ parent }, i) => {
      if (below.has(parent)) below.add(i);
    });
    return [...new Set([...below].map((i) => rides[i]!.body))];
  });

  /** joints that carry a tip: turned back by hand, the tip would be pushed into the ground again and again */
  const isTipped = hanging.map((_, index) =>
    segments.some((segment, i) => {
      if (!segment.isTip) return false;
      for (let at = i; at >= 0; at = segments[at]!.parent) if (at === joints[index]!.child) return true;
      return false;
    }),
  );

  /**
   * Thin limbs under a heavy body give way, Rapier's limits being soft: a hinge far beyond its range is turned back
   * with all that hangs on it.
   */
  const correct = (): void => {
    joints.forEach((held, index) => {
      if (!held.isHinge || isTipped[index]) return;
      const { joint, ranges } = held;
      const angle = turnOf(held)[0];
      const [min, max] = ranges[0]!;
      const beyond = angle - MathUtils.clamp(angle, min - SLACK, max + SLACK);
      // one that started there is still on its way in
      if (beyond === 0 || age < TIGHTEN) return;
      const parent = joint.body1();
      const axis = new Vector3(1, 0, 0).applyQuaternion(toQuaternion(parent.rotation()).multiply(toQuaternion(joint.frameX1())));
      const back = new Quaternion().setFromAxisAngle(axis, -beyond * CORRECTION);
      const pivot = toVector(joint.anchor1()).applyQuaternion(toQuaternion(parent.rotation())).add(toVector(parent.translation()));
      for (const body of hanging[index]!) {
        body.setTranslation(toVector(body.translation()).sub(pivot).applyQuaternion(back).add(pivot), true);
        body.setRotation(back.clone().multiply(toQuaternion(body.rotation())), true);
      }
      // and it stops turning further out
      const child = rides[held.child]!.body;
      const spin = toVector(child.angvel());
      const outward = (spin.clone().sub(toVector(parent.angvel())).dot(axis)) * Math.sign(beyond);
      if (outward > 0) child.setAngvel(spin.addScaledVector(axis, -outward * Math.sign(beyond)), true);
    });
  };

  let owed = 0;
  let isDriven = false;
  return {
    /** steps the world, so the host does not while this lives */
    update(frame: number): void {
      const { timestep } = world;
      const { numSolverIterations } = world.integrationParameters;
      const { lengthUnit } = world;
      world.lengthUnit = scale;
      world.timestep = TICK;
      world.integrationParameters.numSolverIterations = isDriven ? DRIVEN_ITERATIONS : SOLVER_ITERATIONS;
      for (owed += Math.min(frame, MAX_FRAME); owed >= TICK - 1e-9; owed -= TICK) {
        holdRanges();
        world.step();
        age += TICK;
        // turning bodies back by hand would push them through what is in the way
        if (!isDriven) correct();
      }
      world.timestep = timestep;
      world.lengthUnit = lengthUnit;
      world.integrationParameters.numSolverIterations = numSolverIterations;
    },
    /**
     * Turns joints toward angles with their muscles, radians from the rest frame by segment: the bend alone for a hinge,
     * bend, twist and side for a ball joint. No muscle gives more than `most` newton meters.
     */
    drive(angles: ReadonlyMap<number, number | readonly number[]>, most: number): void {
      // a limp one lies within its limp ranges, working muscles have the reach of the living animal
      if (!isDriven) {
        for (const held of joints) {
          const working = segments[held.child]!.working;
          if (working) held.ranges = held.ranges.map((range, i): Range => (range[0] === range[1] ? range : [working.bend, working.twist, working.side][i]!));
        }
      }
      isDriven = true;
      torque = most;
      for (const { joint, child, ranges } of joints) {
        const angle = angles.get(child);
        if (angle === undefined) continue;
        const three = typeof angle === 'number' ? [angle, 0, 0] : angle;
        const strength = torque / FULL_PULL;
        const damping = strength * MUSCLE_DAMPING;
        if (joint instanceof rapier.RevoluteImpulseJoint) {
          joint.configureMotorModel(rapier.MotorModel.ForceBased);
          joint.configureMotorPosition(MathUtils.clamp(three[0]!, ...ranges[0]!), strength, damping);
          (joint as unknown as { rawSet: RawJointSet }).rawSet.jointSetMotorMaxForce(joint.handle, axes[0]!, torque);
        } else {
          aims.set(child, { angles: three, strength, damping });
        }
        rides[child]!.body.wakeUp();
      }
    },
    pose(): RagdollPose[] {
      return segments.map(({ length }, i) => {
        const { body, start, orientation } = rides[i]!;
        const rotation = toQuaternion(body.rotation());
        const at = start.clone().applyQuaternion(rotation).add(toVector(body.translation()));
        const turned = rotation.multiply(orientation);
        return { start: at, orientation: turned, end: WORLD_UP.clone().multiplyScalar(length).applyQuaternion(turned).add(at) };
      });
    },
    /** how far the worst joint is outside its range, radians */
    get excess(): number {
      return Math.max(0, ...joints.flatMap((held) => turnOf(held).map((angle, i) => Math.max(held.ranges[i]![0] - angle, angle - held.ranges[i]![1]))));
    },
    /** fastest any body moves, meters per second */
    get speed(): number {
      return Math.max(...bodies.map((body) => Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z)));
    },
    /** the floating origin moved by (x, z) */
    shift(x: number, z: number): void {
      for (const body of bodies) {
        const at = body.translation();
        body.setTranslation({ x: at.x - x, y: at.y, z: at.z - z }, true);
      }
    },
    dispose(): void {
      // takes colliders and joints with them
      for (const body of bodies) world.removeRigidBody(body);
    },
  };
}
