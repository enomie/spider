/**
 * A creature gone limp: its pose as segments of the ragdoll, which then writes the pose it lies in back, so the drawing
 * and hits go on as before. Body nodes that bend hang on ball joints, rigid ones are carried; every leg segment is a
 * hinge, and so are pincers and tails. Other appendages, wings and wing cases ride on their body node.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { nodeThicknesses, type CreatureDefinition, TIP_LENGTH } from '../shared/creature-definition';
import { expandAppendages } from './appendage';
import { balanceOf } from './balance';
import type { CreaturePose } from './creature';
import { computeLegPoints, type LegChain } from './leg-solver';
import { createLimb, isFrontPair, type LimbBody } from './limb';
import { isOnBack } from './posture';
import { createResolver } from './resolver';
import { createRagdoll, type RagdollPose, type RagdollSegment } from './ragdoll';
import { createRise } from './rise';
import { GRAVITY } from '../shared/constants';

/** kilograms per cubic meter */
const DENSITY = 1000;
/** the lightest a limb segment is, as a share of the whole body: thinner ones would tremble */
const LEAST_MASS = 0.01;
/** degrees a bending body node twists */
const TWIST = 10;
/** seconds to get onto the belly and to push up from there, and by which each node of a long body turning over is late */
const ROLL = 0.7;
const PUSH = 0.6;
const ROLL_DELAY = 0.07;
/** seconds over which the movement takes over from one that stands by itself */
const HAND_OVER = 0.3;
/** longest leg that still gets up at that pace */
const QUICK_REACH = 0.5;
/** appendages heavy enough to hang on their own */
const HANGING: ReadonlySet<string> = new Set(['pincer', 'stinger']);
const UP = new Vector3(0, 1, 0);
/**
 * Collision groups, so that legs do not pass through the body or each other. Hips sit inside the body and meet only the
 * world.
 */
const [BODY, LEG, HIP] = [0x0002, 0x0004, 0x0008];
const meeting = (own: number, others: number): number => (own << 16) | (0xffff & ~(BODY | LEG | HIP)) | others;
const NONE = [0, 0] as const;
/** a segment points back along the body: its y against the node's z */
export const BACKWARD = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

/** how the segments of a chain lie at rest, in body space: y along each, x the axis its joint turns about */
function orientAtRest(chain: LegChain, points: readonly Vector3[]): Quaternion[] {
  let heading = chain.heading;
  return chain.segments.map(({ joint }, i) => {
    if (joint.axis === 'yaw') heading += joint.rest;
    const theta = chain.side * MathUtils.degToRad(heading);
    const y = points[i + 1]!.clone().sub(points[i]!).normalize();
    // a positive turn is a positive angle of the definition, also on a segment pitched past upright
    const x = joint.axis === 'yaw' ? UP.clone().multiplyScalar(chain.side) : new Vector3(-Math.cos(theta), 0, Math.sin(theta));
    x.addScaledVector(y, -x.dot(y)).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
  });
}

/** `unturned` turned about its x, and only then by what is left, so that its y lies `along` */
function turnOnto(unturned: Quaternion, along: Vector3): Quaternion {
  const local = along.clone().normalize().applyQuaternion(unturned.clone().invert());
  const turned = unturned.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.atan2(local.z, local.y)));
  const y = UP.clone().applyQuaternion(turned);
  return new Quaternion().setFromUnitVectors(y, along.clone().normalize()).multiply(turned);
}

/** what a ragdoll needs of an earlier pose, copied, since a creature writes its pose in place */
export const snapshotPose = (pose: CreaturePose): CreaturePose => ({
  ...pose,
  bodyNodes: pose.bodyNodes.map((point) => point.clone()),
  bodyOrientations: pose.bodyOrientations.map((q) => q.clone()),
  legs: pose.legs.map((leg) => ({ ...leg, points: leg.points.map((point) => point.clone()) })),
  appendages: pose.appendages.map(({ points }) => ({ points: points.map((point) => point.clone()) })),
});

/** joint ranges a lying creature has beyond those it walks with, degrees */
export interface Limber {
  /** between the first body node and the second */
  waist: { bend: number; twist: number };
  /** the furthest a femur lifts toward the belly */
  femurMin: number;
}

/** the angle of each leg segment in a pose, degrees as the definition counts them; for legs of yaw and pitch joints */
export function measureLegAngles(definition: CreatureDefinition, pose: CreaturePose): number[][] {
  return pose.legs.map((leg, i) => {
    const pair = definition.legs[Math.floor(i / 2)]!;
    const back = pose.bodyOrientations[leg.bodyNode]!.clone().invert();
    let elevation = 0;
    return pair.segments.map(({ joint }, j) => {
      const along = leg.points[j + 1]!.clone().sub(leg.points[j]!).applyQuaternion(back).normalize();
      if (joint.axis === 'yaw') {
        // the heading turns from straight ahead to the side of the leg
        return MathUtils.radToDeg(Math.atan2(along.x * (i % 2 === 0 ? 1 : -1), along.z)) - pair.heading;
      }
      const before = elevation;
      elevation = MathUtils.radToDeg(Math.asin(MathUtils.clamp(along.y, -1, 1)));
      return elevation - before;
    });
  });
}

/** where one lying like this stands up: the place to build it at, on the ground there, and the way it faces */
export function findCreatureStand({ bodyNodes, orientation }: CreaturePose): { position: Vector3; heading: number } {
  // a creature is built from its head: anywhere else would move it along its body
  const position = bodyNodes[0]!.clone();
  const [head, tail] = [bodyNodes[0]!, bodyNodes.at(-1)!];
  const facing = head.distanceToSquared(tail) > 0 ? head.clone().sub(tail) : new Vector3(0, 0, 1).applyQuaternion(orientation);
  // what rises or hangs from the back says nothing about the way it faces, and points sideways once it lies on a side
  const back = UP.clone().applyQuaternion(orientation);
  facing.addScaledVector(back, -facing.dot(back));
  return { position, heading: Math.atan2(facing.x, facing.z) };
}

export interface CreatureRagdollOptions {
  limber?: Limber;
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: CreatureDefinition;
  /** written to on every update */
  pose: CreaturePose;
  /** where it was `dt` seconds ago: gives the speed it goes limp with */
  before?: CreaturePose;
  dt?: number;
}

/** the definition with the joints a limber one has */
const loosen = (definition: CreatureDefinition, { waist, femurMin }: Limber): CreatureDefinition => ({
  ...definition,
  body: definition.body.map((node, i) => (i === 1 ? { ...node, bend: waist.bend } : node)),
  legs: definition.legs.map((pair) => ({
    ...pair,
    segments: pair.segments.map((segment, i) => (i === 1 ? { ...segment, joint: { ...segment.joint, min: femurMin } } : segment)),
  })),
});

/**
 * The body of a creature as segments, with how each lies in a pose of it: the ragdoll of the limp one and the body
 * volume of every one are built from this. `pose` gives the lengths the segments have.
 */
export function describeCreature(definition: CreatureDefinition, pose: CreaturePose, limber?: Limber) {
  const segments: RagdollSegment[] = [];
  /** how each segment lies in a pose of the creature, in the order of the segments */
  const lying: ((of: CreaturePose, above: readonly RagdollPose[]) => RagdollPose)[] = [];
  const add = (segment: RagdollSegment, lies: (typeof lying)[number]): number => {
    lying.push(lies);
    return segments.push(segment) - 1;
  };
  const toPoses = (of: CreaturePose): RagdollPose[] => {
    const poses: RagdollPose[] = [];
    for (const lies of lying) poses.push(lies(of, poses));
    return poses;
  };

  const bodyPose = (of: CreaturePose, i: number) => {
    const orientation = of.bodyOrientations[i]!.clone().multiply(BACKWARD);
    const half = UP.clone().applyQuaternion(orientation).multiplyScalar(definition.body[i]!.size[2] / 2);
    return { start: of.bodyNodes[i]!.clone().sub(half), orientation, end: of.bodyNodes[i]!.clone().add(half) };
  };
  const volumes = definition.body.map(({ size: [w, h, l] }) => (Math.PI / 6) * w * h * l);
  const whole = volumes.reduce((sum, v) => sum + v, 0) * DENSITY;
  definition.body.forEach(({ size: [w, h, l], bend = 0 }, i) => {
    const angle = MathUtils.degToRad(bend);
    // the waist of a limber one turns further than a joint of a walking body
    const twist = MathUtils.degToRad(i === 1 && limber ? limber.waist.twist : Math.min(bend, TWIST));
    add(
      {
        parent: i - 1,
        isCarried: i > 0 && !bend,
        length: l,
        thickness: [Math.min(w, h) / 2, Math.min(w, h) / 2],
        box: [w, h],
        mass: volumes[i]! * DENSITY,
        frame: new Quaternion(),
        groups: meeting(BODY, LEG),
        joint: { isHinge: false, bend: [-angle, angle], twist: [-twist, twist], side: [-angle, angle] },
      },
      (of) => bodyPose(of, i),
    );
  });

  /** one leg or appendage: its segments as hinges; returns where they are */
  const addChain = (
    chain: LegChain,
    thicknesses: readonly number[],
    node: number,
    pick: (of: CreaturePose) => readonly Vector3[],
    count: number,
  ): number[] => {
    const rest = computeLegPoints(chain, chain.segments.map(({ joint }) => joint.rest), Array.from({ length: chain.segments.length + 1 }, () => new Vector3()));
    const own = orientAtRest(chain, rest);
    let parent = node;
    /** how the parent lies at rest, in body space: a body segment points back */
    let parentRest = BACKWARD;
    return chain.segments.slice(0, count).map((segment, i) => {
      const { min, max, rest: at, axis } = segment.joint;
      const turn = [MathUtils.degToRad(min - at), MathUtils.degToRad(max - at)] as const;
      const frame = parentRest.clone().invert().multiply(own[i]!);
      const above = parent;
      /** the parent of the first is a body segment, which lies as its node does */
      const lies = (of: CreaturePose, poses: readonly RagdollPose[]): RagdollPose => {
        const [start, end] = [pick(of)[i]!.clone(), pick(of)[i + 1]!.clone()];
        return { start, end, orientation: turnOnto(poses[above]!.orientation.clone().multiply(frame), end.clone().sub(start)) };
      };
      const radius = (thicknesses[i]! + thicknesses[i + 1]!) / 2;
      const index = add(
        {
          parent,
          length: pick(pose)[i]!.distanceTo(pick(pose)[i + 1]!),
          thickness: [thicknesses[i]!, thicknesses[i + 1]!],
          mass: Math.max(whole * LEAST_MASS, Math.PI * radius ** 2 * segment.length * DENSITY),
          frame,
          groups: i === 0 ? meeting(HIP, 0) : meeting(LEG, BODY | LEG),
          joint: { isHinge: true, bend: axis === 'yaw' && chain.side < 0 ? [-turn[1], -turn[0]] : turn, twist: NONE, side: NONE },
        },
        lies,
      );
      parent = index;
      parentRest = own[i]!;
      return index;
    });
  };

  const legs = pose.legs.map((leg, i) => {
    const pair = definition.legs[Math.floor(i / 2)]!;
    const side = i % 2 === 0 ? 1 : -1;
    const [x, y, z] = pair.mount;
    const chain = { mount: new Vector3(x * side, y, z), side: side as 1 | -1, heading: pair.heading, segments: pair.segments };
    return addChain(chain, nodeThicknesses(pair), leg.bodyNode, (of) => of.legs[i]!.points, leg.segmentCount);
  });
  const chains = expandAppendages(definition);
  const appendages = chains.map((chain, i) => {
    const { tip, bodyNode } = chain.definition;
    if (!HANGING.has(tip)) return null;
    return addChain(chain, nodeThicknesses(chain.definition), bodyNode, (of) => of.appendages[i]!.points, chain.segments.length);
  });

  // large tips touch the ground too; they ride on the end of their arm, or on the body with an arm that does, and
  // weigh next to nothing, so the creature falls as it did. They come last, after what getting up moves
  const limbCount = segments.length;
  chains.forEach(({ definition: appendage, segments: own }, i) => {
    const { tip, fingers, bodyNode } = appendage;
    if (tip !== 'pincer' && tip !== 'stinger' && tip !== 'blade') return;
    const length = own.at(-1)!.thickness * (fingers?.length ?? TIP_LENGTH[tip]);
    const end = nodeThicknesses({ ...appendage, segments: own }).at(-1)!;
    // one capsule around both fingers of a pincer, a slimmer one along a single point
    const radius = tip === 'pincer' ? end : end / 2;
    add(
      {
        parent: appendages[i]?.at(-1) ?? bodyNode,
        isCarried: true,
        isTip: true,
        length,
        thickness: [radius, radius],
        mass: whole * LEAST_MASS,
        frame: new Quaternion(),
        joint: { isHinge: true, bend: NONE, twist: NONE, side: NONE },
      },
      (of) => {
        const points = of.appendages[i]!.points;
        const along = points.at(-1)!.clone().sub(points.at(-2)!).normalize();
        const start = points.at(-1)!.clone();
        return { start, end: start.clone().addScaledVector(along, length), orientation: new Quaternion().setFromUnitVectors(UP, along) };
      },
    );
  });

  const body: LimbBody = {
    segments,
    limbs: legs.flatMap((indices, leg) => (indices.length > 0
      ? [createLimb(segments, indices, leg % 2 === 0 ? 1 : -1, isFrontPair(Math.floor(leg / 2), definition.legs.length))]
      : [])),
    // its body nodes, from the head back; a segment points back along its node
    trunk: definition.body.map((_, i) => i),
    facing: BACKWARD.clone().invert(),
  };

  return { body, toPoses, chains, legs, appendages, limbCount };
}

export function createCreatureRagdoll({ rapier, world, definition: walking, pose, before, dt = 0, limber }: CreatureRagdollOptions) {
  const definition = limber ? loosen(walking, limber) : walking;
  const { body, toPoses, chains, legs, appendages, limbCount } = describeCreature(definition, pose, limber);
  const { segments } = body;
  // limp, lying and getting up go through the same resolver as walking
  const resolver = definition.isSolid ? createResolver(rapier, world, definition, pose) : null;
  const worldUp = UP.clone();
  resolver?.resolve(worldUp);

  /** what rides on a body node: its place in that node, taken once */
  const ride = (node: number) => {
    const back = pose.bodyOrientations[node]!.clone().invert();
    const from = pose.bodyNodes[node]!.clone();
    return {
      node,
      place: (point: Vector3) => point.clone().sub(from).applyQuaternion(back),
      turn: (q: Quaternion) => back.clone().multiply(q),
    };
  };
  const put = (of: CreaturePose, point: Vector3, local: Vector3, node: number) =>
    point.copy(local).applyQuaternion(of.bodyOrientations[node]!).add(of.bodyNodes[node]!);
  const riding = chains.map((chain, i) => {
    if (appendages[i]) return null;
    const { node, place } = ride(chain.definition.bodyNode);
    return { node, points: pose.appendages[i]!.points.map(place) };
  });
  const cases = pose.wingCases.map(({ position, orientation }, i) => {
    const { node, place, turn } = ride(definition.wingCases![Math.floor(i / 2)]!.bodyNode);
    return { node, position: place(position), orientation: turn(orientation) };
  });
  const wings = pose.wings.map(({ points, samples }, i) => {
    const { node, place } = ride(definition.wings![Math.floor(i / 2)]!.bodyNode);
    return { node, points: points.map(place), samples: samples.map((sample) => sample.map(place)) };
  });

  const ragdoll = createRagdoll({
    rapier, world, segments, poses: toPoses(pose), before: before && toPoses(before), dt,
    scale: definition.scale ?? 1,
  });

  /** points of a chain from its segments; what was added since it went limp goes on straight */
  const writeChain = (of: CreaturePose, points: Vector3[], indices: readonly number[], poses: readonly RagdollPose[], node: number, mount: Vector3): void => {
    indices.forEach((index, j) => points[j]!.copy(poses[index]!.start));
    if (indices.length === 0) put(of, points[0]!, mount, node);
    else points[indices.length]!.copy(poses[indices.at(-1)!]!.end);
    for (let j = indices.length + 1; j < points.length; j++) points[j]!.copy(points[j - 1]!);
  };

  const write = (of: CreaturePose, poses: readonly RagdollPose[]): void => {
    definition.body.forEach((_, i) => {
      const { start, end, orientation } = poses[i]!;
      of.bodyNodes[i]!.addVectors(start, end).multiplyScalar(0.5);
      of.bodyOrientations[i]!.copy(orientation).multiply(BACKWARD.clone().invert());
    });
    of.orientation.copy(of.bodyOrientations[0]!);
    of.legs.forEach((leg, i) => {
      const [x, y, z] = definition.legs[Math.floor(i / 2)]!.mount;
      writeChain(of, leg.points, legs[i]!, poses, leg.bodyNode, new Vector3(i % 2 === 0 ? x : -x, y, z));
      leg.foot.copy(leg.points[leg.segmentCount]!);
      leg.isSwinging = false;
    });
    appendages.forEach((indices, i) => {
      const { points } = of.appendages[i]!;
      const chain = chains[i]!;
      if (indices) writeChain(of, points, indices, poses, chain.definition.bodyNode, chain.mount);
      else points.forEach((point, j) => put(of, point, riding[i]!.points[j]!, riding[i]!.node));
    });
    cases.forEach(({ node, position, orientation }, i) => {
      put(of, of.wingCases[i]!.position, position, node);
      of.wingCases[i]!.orientation.copy(of.bodyOrientations[node]!).multiply(orientation);
    });
    wings.forEach(({ node, points, samples }, i) => {
      const wing = of.wings[i]!;
      wing.blur = 0;
      wing.points.forEach((point, j) => put(of, point, points[j]!, node));
      wing.samples.forEach((sample, k) => sample.forEach((point, j) => put(of, point, samples[k]![j]!, node)));
    });
  };

  /** the standing pose let down until the body rests on the ground, the feet where they stand */
  const lieOnBelly = (standing: CreaturePose, ground: number): CreaturePose => {
    const belly = snapshotPose(standing);
    const drop = Math.max(0, Math.min(...definition.body.map(({ size }, i) => belly.bodyNodes[i]!.y - size[1] / 2 - ground)));
    for (const node of belly.bodyNodes) node.y -= drop;
    for (const { points } of belly.appendages) for (const point of points) point.y = Math.max(ground, point.y - drop);
    for (const { points, segmentCount } of belly.legs) {
      for (let j = 0; j <= segmentCount; j++) points[j]!.y -= drop * (1 - j / Math.max(1, segmentCount));
    }
    return belly;
  };

  /**
   * How it lies now, to get up from; call before disposing. Given how the movement stands where it gets up, which is
   * written over until it is there.
   */
  const takeLying = (isStanding = false) => {
    const from = ragdoll.pose();
    const isTurningOver = isOnBack(UP.clone().applyQuaternion(pose.bodyOrientations[0]!).y);
    return (standing: CreaturePose, ground: number) => {
      // from its back a long body rolls over one node after the other; in any other lie it just gets up
      const delays = new Map(isTurningOver && definition.body.length > 2 ? definition.body.map((_, i) => [i, i * ROLL_DELAY] as const) : []);
      // long legs have further to swing
      const reach = Math.max(...definition.legs.map((leg) => leg.segments.reduce((sum, { length }) => sum + length, 0)));
      const pace = Math.max(1, Math.sqrt(reach / QUICK_REACH));
      const rise = createRise({
        segments: segments.slice(0, limbCount),
        from: from.slice(0, limbCount),
        // one that stands by its own strength only has the little left that is between it and the movement's pose
        keys: isStanding
          ? [{ poses: toPoses(standing).slice(0, limbCount), duration: HAND_OVER }]
          : [
              { poses: toPoses(lieOnBelly(standing, ground)).slice(0, limbCount), duration: ROLL * pace },
              { poses: toPoses(standing).slice(0, limbCount), duration: PUSH * pace },
            ],
        ground,
        delays: isStanding ? new Map() : delays,
      });
      const rising = walking.isSolid ? createResolver(rapier, world, walking, standing) : null;
      const put = (dt: number): void => {
        write(standing, rise.update(dt));
        rising?.resolve(worldUp);
      };
      put(0);
      return {
        update: put,
        get isDone() {
          return rise.isDone;
        },
        /** the floating origin moved by (x, z) */
        shift(x: number, z: number): void {
          rise.shift(x, z);
          rising?.shift(x, z);
          put(0);
        },
      };
    };
  };

  /** of the whole body, newton meters: what its legs can turn with */
  const weight = segments.reduce((sum, { mass }) => sum + mass, 0) * GRAVITY;

  return {
    /** the one body description, see `limb.ts` */
    body,
    muscles: ragdoll,
    /**
     * Works the legs: the angle of each leg segment in degrees as the definition counts them, `strength` in body weights
     * times a meter.
     */
    drive(angleOf: (leg: number, segment: number) => number, strength: number): void {
      const angles = new Map<number, number>();
      legs.forEach((indices, leg) => {
        const own = definition.legs[Math.floor(leg / 2)]!.segments;
        indices.forEach((index, i) => {
          const { axis, rest } = own[i]!.joint;
          const turn = MathUtils.degToRad(angleOf(leg, i) - rest);
          angles.set(index, axis === 'yaw' && leg % 2 === 1 ? -turn : turn);
        });
      });
      ragdoll.drive(angles, strength * weight, strength * weight * 0.1);
    },
    /** the angle of each leg segment as it lies now */
    angles: () => measureLegAngles(definition, pose),
    /** how far its back points up, and its side of the even legs: -1..1 */
    lean() {
      const orientation = pose.bodyOrientations[0]!;
      return { up: UP.clone().applyQuaternion(orientation).y, side: new Vector3(1, 0, 0).applyQuaternion(orientation).y };
    },
    update(frame: number): void {
      ragdoll.update(frame);
      write(pose, ragdoll.pose());
      resolver?.resolve(worldUp);
    },
    get excess() {
      return ragdoll.excess;
    },
    get speed() {
      return ragdoll.speed;
    },
    shift(x: number, z: number): void {
      ragdoll.shift(x, z);
      resolver?.shift(x, z);
      write(pose, ragdoll.pose());
      resolver?.resolve(worldUp);
    },
    takeLying,
    /** whether it has the legs to get up on; with too few it stays lying */
    get canGetUp() {
      return !balanceOf(pose.legs.map((leg, i) => leg.segmentCount === definition.legs[Math.floor(i / 2)]!.segments.length)).isDowned;
    },
    dispose: () => ragdoll.dispose(),
  };
}
