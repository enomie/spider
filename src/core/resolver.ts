/**
 * The resolver: the last step of a tick. The states propose a pose, this carries out as much of it as the world allows,
 * coming from the last pose it allowed. The trunk is pushed out and up, each leg answers to contact through its IK, or
 * stays behind and lifts its foot, and appendages bend away. It knows no state and no animal.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import type { CreatureDefinition } from '../shared/creature-definition';
import { TICK } from '../shared/constants';
import { createCreatureVolume, type VolumePart } from './body-volume';
import type { CreaturePose } from './creature/types';
import { solveLeg, type LegChain } from './leg-solver';
import { createPenetration } from './penetration';
import type { GroundFilter } from './surface';

/** depth that counts as touching, meters for a big one */
const TOUCH = 0.006;
/** fastest one already inside is pushed out, meters per second for a big one */
const PUSH_OUT = 2.5;
/** most looks along the way of one tick, and tries to get clear at one */
const MOST_LOOKS = 6;
const TRIES = 4;
/** pushes of the trunk at one look, heights tried to get over something, and turns of a chain that bends away */
const PUSHES = 10;
const LIFTS = 8;
const BENDS = 8;
/** halvings to find how far a leg can go */
const HALVINGS = 4;
/** where else a foot that cannot go where it wants tries: share of the way out, and height in leg lengths */
const TUCKS = [[1, 0.15], [0.7, 0.1], [1, 0.35], [0.7, 0.35], [0.4, 0.2], [1.2, 0], [1.3, 0.25], [1, 0.6], [0.5, 0.6], [1.3, -0.1]] as const;

export function createResolver(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  definition: CreatureDefinition,
  pose: CreaturePose,
  isGround?: GroundFilter,
) {
  const scale = definition.scale ?? 1;
  const touch = TOUCH * scale;
  const volume = createCreatureVolume(definition, pose);
  const penetration = createPenetration(rapier, world, isGround);
  const legs = pose.legs.map((_, i) => {
    const pair = definition.legs[Math.floor(i / 2)]!;
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const [x, y, z] = pair.mount;
    const chain: LegChain = { mount: new Vector3(x * side, y, z), side, heading: pair.heading, segments: pair.segments };
    return { chain, span: pair.segments.reduce((sum, { length }) => sum + length, 0), foot: new Vector3() };
  });
  // the hips only yaw: no lifting of a foot gets them clear, so the trunk has to
  const trunk = volume.parts.filter((part) => part.kind === 'trunk' || (part.kind === 'leg' && part.segment === 0));
  const legParts = legs.map((_, leg) => volume.parts.filter((part) => part.kind === 'leg' && part.index === leg));
  const appendageParts = pose.appendages.map((_, a) => volume.parts.filter((part) => part.kind === 'appendage' && part.index === a));
  /** what the world allowed last: the middle of the trunk, and the angles of every leg */
  const last = { trunk: new Vector3(), points: legs.map((): Vector3[] => []), isKnown: false, isClear: false };

  const offset = new Vector3();
  const normal = new Vector3();
  const up = new Vector3();

  const moved = new Vector3();
  const push = new Vector3();
  let centers: Vector3[] = [];
  const depthAt = (shift: Vector3): number => {
    trunk.forEach((part, j) => part.position.copy(centers[j]!).add(shift));
    // capsules are measured from their ends
    trunk.forEach((part) => {
      if (part.half) return;
      moved.subVectors(part.position, push.addVectors(part.from, part.to).multiplyScalar(0.5));
      part.from.add(moved);
      part.to.add(moved);
    });
    return penetration.deepest(trunk, normal).depth;
  };

  /** pushes the trunk clear, looking along its way so that nothing thin is skipped; returns by how much */
  const resolveTrunk = (): Vector3 => {
    offset.set(0, 0, 0);
    const proposed = pose.bodyNodes[0]!;
    const way = last.isKnown ? new Vector3().subVectors(proposed, last.trunk) : new Vector3();
    const thinnest = Math.min(...trunk.map((part) => part.radius));
    const looks = Math.min(MOST_LOOKS, Math.max(1, Math.ceil(way.length() / thinnest)));
    centers = trunk.map((part) => part.position.clone());
    const at = new Vector3();
    // only one that was inside already comes out slowly, so it is never thrown
    const most = last.isClear ? Infinity : PUSH_OUT * scale * TICK;
    let left = most;
    for (let look = 1; look <= looks; look++) {
      const behind = way.clone().multiplyScalar(look / looks - 1);
      for (let i = 0; i < PUSHES; i++) {
        const depth = depthAt(at.addVectors(behind, offset));
        if (depth <= touch || left <= 0) break;
        // what stands against the way is got over, if that is not too far
        if (last.isClear && normal.dot(way) < -0.5 * way.length()) {
          const lift = liftOver(at, behind);
          if (lift !== null) {
            offset.addScaledVector(up, lift);
            break;
          }
        }
        // over what is in the way rather than back from it, unless it is above
        if (normal.dot(up) > -0.3) normal.addScaledVector(up, 1 - Math.max(0, normal.dot(up))).normalize();
        const step = Math.min(depth / 0.7, left);
        left -= step;
        offset.addScaledVector(normal, step);
      }
    }
    return offset;
  };

  const raised = new Vector3();
  /** how far up the trunk has to go from `at` to be clear, up to a stance height and a half; null if that is no way */
  const liftOver = (at: Vector3, behind: Vector3): number | null => {
    for (let k = 1; k <= LIFTS; k++) {
      const height = (k / LIFTS) * definition.stanceHeight * 1.5;
      if (depthAt(raised.copy(at).addScaledVector(up, height)) <= touch) return height;
    }
    depthAt(raised.addVectors(behind, offset));
    return null;
  };

  const back = new Quaternion();
  const target = new Vector3();
  const scratch: number[] = [];
  const between: Vector3[] = [];

  const depthOf = (parts: readonly VolumePart[]) => penetration.deepest(parts, normal).depth;

  /** the leg reaching for a point of the world, written into the pose and the volume; returns how deep it is */
  const reachLeg = (i: number, point: Vector3): number => {
    const { chain } = legs[i]!;
    const state = pose.legs[i]!;
    const at = pose.bodyNodes[state.bodyNode]!;
    const facing = pose.bodyOrientations[state.bodyNode]!;
    target.copy(point).sub(at).applyQuaternion(back.copy(facing).invert());
    solveLeg(chain, target, scratch, state.points);
    for (const joint of state.points) joint.applyQuaternion(facing).add(at);
    volume.updateLeg(pose, i);
    return depthOf(legParts[i]!);
  };

  /** depth of the leg part way from where it was to where `to` has it; only looked at, never drawn */
  const depthOnWay = (i: number, to: readonly Vector3[], share: number): number => {
    const { points } = pose.legs[i]!;
    last.points[i]!.forEach((from, j) => points[j]!.lerpVectors(from, to[j]!, share));
    volume.updateLeg(pose, i);
    return depthOf(legParts[i]!);
  };

  const keep = (i: number): void => {
    last.points[i] = pose.legs[i]!.points.map((point) => point.clone());
  };

  const turn = new Quaternion();
  const along = new Vector3();
  const axis = new Vector3();
  const root = new Vector3();
  /** bends a chain away from what it is in, joint by joint from the one before the deepest, outward */
  const bend = (points: Vector3[], parts: readonly VolumePart[], refresh: () => void): void => {
    for (let k = 0; k < BENDS; k++) {
      const { depth, part } = penetration.deepest(parts, normal);
      if (!part || depth <= touch) return;
      // further in first at its own joint, then ever nearer the root
      const joint = Math.max(0, part.segment - Math.floor((k * (part.segment + 1)) / BENDS));
      root.copy(points[joint]!);
      along.subVectors(part.to, root);
      axis.crossVectors(along, normal);
      if (axis.lengthSq() < 1e-10) return;
      turn.setFromAxisAngle(axis.normalize(), Math.min(0.6, (depth * 1.5) / Math.max(along.length(), 1e-3)));
      for (let j = joint + 1; j < points.length; j++) points[j]!.sub(root).applyQuaternion(turn).add(root);
      refresh();
    }
  };

  const resolveLeg = (i: number, isMoved: boolean): void => {
    const leg = legs[i]!;
    const { chain } = leg;
    const state = pose.legs[i]!;
    // a stump has no foot to place: it bends away
    if (state.segmentCount < chain.segments.length) {
      last.points[i] = [];
      return bend(state.points, legParts[i]!, () => volume.updateLeg(pose, i));
    }
    const tip = chain.segments.length;
    const before = last.points[i]!;
    // after a push the leg reaches for its foot again, from where the body is now
    const foot = leg.foot.copy(state.points[tip]!);
    if (isMoved) foot.copy(state.foot);
    let depth = isMoved ? reachLeg(i, foot) : (volume.updateLeg(pose, i), depthOf(legParts[i]!));
    const radius = legParts[i]!.at(-1)!.radius;
    const travel = before.length > 0 ? before[tip]!.distanceTo(state.points[tip]!) : 0;
    const looks = Math.min(MOST_LOOKS, Math.max(1, Math.ceil(travel / (2 * radius))));
    if (depth <= touch && looks === 1) return keep(i);
    let best = { depth, aim: state.points[tip]!.clone() };
    const aim = foot.clone();
    const attempt = (): void => {
      depth = reachLeg(i, aim);
      if (depth < best.depth) best = { depth, aim: aim.clone() };
    };
    if (depth > touch) {
      // the IK against the contact: aim as much further out as it is deep
      for (let k = 0; k < TRIES && depth > touch; k++) {
        aim.addScaledVector(normal.addScaledVector(up, 0.5).normalize(), depth * 1.5);
        attempt();
      }
      // still in: draw the foot up and in, until one way is clear
      for (let k = 0; k < TUCKS.length && best.depth > touch; k++) {
        const [out, lift] = TUCKS[k]!;
        aim.copy(state.points[0]!).lerp(foot, out).addScaledVector(up, lift * leg.span);
        attempt();
      }
      reachLeg(i, best.aim);
      // no way the joints allow is clear: it bends away where it is
      if (best.depth > touch) bend(state.points, legParts[i]!, () => volume.updateLeg(pose, i));
    }
    // looking on the way from where it was, so that nothing thin is skipped
    if (before.length > 0 && looks > 1) {
      const to = state.points.map((point, j) => (between[j] ??= new Vector3()).copy(point));
      let clear = 0;
      let blocked = 0;
      for (let look = 1; look < looks && blocked === 0; look++) {
        if (depthOnWay(i, to, look / looks) <= touch) clear = look / looks;
        else blocked = look / looks;
      }
      if (blocked > 0 && depthOnWay(i, to, 0) <= touch) {
        for (let k = 0; k < HALVINGS; k++) {
          const half = (clear + blocked) / 2;
          if (depthOnWay(i, to, half) <= touch) clear = half;
          else blocked = half;
        }
        // as far as it gets; where that is nowhere, the foot lifts from where it is, to get over
        aim.lerpVectors(before[tip]!, to[tip]!, clear);
        if (clear < 0.5 / looks) aim.addScaledVector(up, 2 * radius);
        // one the joints cannot hold clear either goes where it was headed, over in one tick
        if (reachLeg(i, aim) > Math.max(touch, best.depth)) {
          to.forEach((point, j) => state.points[j]!.copy(point));
          volume.updateLeg(pose, i);
        }
      } else {
        to.forEach((point, j) => state.points[j]!.copy(point));
        volume.updateLeg(pose, i);
      }
    }
    keep(i);
  };

  /** every point of the pose that is not a leg point comes along with the trunk */
  const carried = (): Vector3[] => [
    ...pose.bodyNodes,
    ...pose.legs.flatMap((leg) => leg.points),
    ...pose.appendages.flatMap(({ points }) => points),
    ...pose.wingCases.map(({ position }) => position),
    ...pose.wings.flatMap(({ points, samples }) => [...points, ...samples.flat()]),
  ];

  return {
    /** the parts, where the resolved pose has them */
    parts: volume.parts,
    /** makes the pose one the world allows; returns how far the body was pushed, for the movement to take in */
    resolve(bodyUp: Vector3): Vector3 {
      up.copy(bodyUp);
      volume.update(pose);
      resolveTrunk();
      const isMoved = offset.lengthSq() > 0;
      if (isMoved) for (const point of carried()) point.add(offset);
      // the trunk parts were left where they were looked at last
      volume.update(pose);
      legs.forEach((_, i) => resolveLeg(i, isMoved));
      appendageParts.forEach((parts, a) => bend(pose.appendages[a]!.points, parts, () => volume.update(pose)));
      last.trunk.copy(pose.bodyNodes[0]!);
      last.isKnown = true;
      last.isClear = penetration.deepest(trunk).depth <= 2 * touch;
      return offset;
    },
    /** forget the last allowed pose: the next one stands on its own, as after a flight */
    reset(): void {
      last.isKnown = last.isClear = false;
      for (const points of last.points) points.length = 0;
    },
    shift(x: number, z: number): void {
      last.trunk.x -= x;
      last.trunk.z -= z;
      for (const point of last.points.flat()) point.set(point.x - x, point.y, point.z - z);
    },
  };
}
