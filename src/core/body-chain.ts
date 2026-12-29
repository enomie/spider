import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { BodyNodeDefinition } from '../shared/creature-definition';
import type { Surface } from './surface';
import { dampShare } from './math';

/** distance the head moves before the trail gets a new sample */
const SAMPLE_SPACING = 0.04;
/** how fast a bending body node swings into the trail, per second */
const FOLLOW_RATE = 30;
/** seconds by which the last body node comes down after the head on landing */
const SETTLE_SPREAD = 0.2;
/** seconds a body node takes to come down */
const SETTLE_TIME = 0.14;

/** A moving coordinate system that legs are attached to. */
export interface Frame {
  position: Vector3;
  orientation: Quaternion;
  up: Vector3;
}

export interface BodyChain {
  /** one per body node; index 0 is the head frame itself */
  readonly nodes: readonly Frame[];
  /** true while a node is stiffly joined to the head */
  readonly isRigid: readonly boolean[];
  /** distance of each node behind the head, along the body */
  readonly offsets: readonly number[];
  /** lays the trail straight out behind the head, on whatever surface is there */
  reset(): void;
  follow(dt: number): void;
  /** like `reset`, but the bending nodes move there from where they are, one after another */
  lower(): void;
  /** true while a lowered node has not arrived */
  isLowering(node: number): boolean;
  /** moves trail and nodes; the head frame is moved by its owner */
  shift(x: number, z: number): void;
}

/**
 * Body nodes behind the head. A rigid node keeps its place relative to the node before it; a bending one follows the
 * path the head has taken, so long bodies go over walls and edges the way the head did.
 */
export function createBodyChain(
  body: readonly BodyNodeDefinition[],
  head: Frame,
  surface: Surface,
  height: number,
  scale = 1,
): BodyChain {
  const sampleSpacing = SAMPLE_SPACING * scale;
  let length = 0;
  const offsets = body.map(({ spacing }) => (length += spacing));
  const nodes: Frame[] = body.map((_, i) =>
    i === 0 ? head : { position: new Vector3(), orientation: new Quaternion(), up: new Vector3(0, 1, 0) },
  );
  const isRigid: boolean[] = [];
  body.forEach(({ bend }, i) => isRigid.push(i === 0 || (isRigid[i - 1]! && !bend)));
  const directions = body.map(() => new Vector3(0, 0, 1));
  /** newest first */
  const trail: { position: Vector3; up: Vector3 }[] = [];

  const at = new Vector3();
  const atUp = new Vector3();
  /** point of the trail `distance` behind the head */
  const sample = (distance: number): void => {
    let previous = head.position;
    let previousUp = head.up;
    let left = distance;
    for (const { position, up } of trail) {
      const step = previous.distanceTo(position);
      if (step >= left && step > 0) {
        at.lerpVectors(previous, position, left / step);
        atUp.lerpVectors(previousUp, up, left / step).normalize();
        return;
      }
      left -= step;
      previous = position;
      previousUp = up;
    }
    at.copy(previous);
    atUp.copy(previousUp);
  };

  const side = new Vector3();
  const forward = new Vector3();
  const wanted = new Vector3();
  const axis = new Vector3();
  const basis = new Matrix4();
  const place = (blend: number): void => {
    for (let i = 1; i < nodes.length; i++) {
      const node = nodes[i]!;
      const before = nodes[i - 1]!;
      const { spacing, bend } = body[i]!;
      const ahead = forward.set(0, 0, 1).applyQuaternion(before.orientation);
      if (isRigid[i]) {
        node.orientation.copy(before.orientation);
        node.up.copy(before.up);
        node.position.copy(before.position).addScaledVector(ahead, -spacing);
        directions[i]!.copy(ahead);
        continue;
      }
      sample(offsets[i]!);
      wanted.subVectors(before.position, at);
      if (wanted.lengthSq() < 1e-8) wanted.copy(ahead);
      wanted.normalize();
      const direction = directions[i]!.lerp(wanted, blend).normalize();
      // never bend further than the joint allows
      const limit = MathUtils.degToRad(bend ?? 0);
      if (direction.angleTo(ahead) > limit) {
        axis.crossVectors(ahead, direction);
        if (axis.lengthSq() < 1e-8) axis.copy(before.up);
        direction.copy(ahead).applyAxisAngle(axis.normalize(), limit);
      }
      node.position.copy(before.position).addScaledVector(direction, -spacing);
      // cutting a corner must not put a node into it
      surface.keepOutside(at, node.position, height * 0.5);
      node.up.copy(atUp).addScaledVector(direction, -atUp.dot(direction));
      if (node.up.lengthSq() < 1e-6) node.up.copy(before.up);
      node.up.normalize();
      side.crossVectors(node.up, direction).normalize();
      node.orientation.setFromRotationMatrix(basis.makeBasis(side, node.up, axis.crossVectors(side, node.up)));
    }
  };

  /** where each node was when lowering started */
  const raised = body.map(() => ({ position: new Vector3(), orientation: new Quaternion(), up: new Vector3() }));
  let lowered = Infinity;
  const arrival = (i: number): number => (offsets[i]! / Math.max(length, 1e-6)) * SETTLE_SPREAD + SETTLE_TIME;
  const isLowering = (i: number): boolean => !isRigid[i] && lowered < arrival(i);
  /** holds the nodes that have not arrived between where they were and where they belong */
  const hold = (): void => {
    for (let i = 1; i < nodes.length; i++) {
      if (!isLowering(i)) continue;
      const node = nodes[i]!;
      const start = raised[i]!;
      const share = MathUtils.smoothstep(lowered, arrival(i) - SETTLE_TIME, arrival(i));
      node.position.lerpVectors(start.position, node.position, share);
      node.orientation.slerpQuaternions(start.orientation, node.orientation, share);
      node.up.lerpVectors(start.up, node.up, share).normalize();
    }
  };

  const hit = new Vector3();
  const from = new Vector3();
  const to = new Vector3();
  const reset = (): void => {
    lowered = Infinity;
    trail.length = 0;
    const back = new Vector3(0, 0, -1).applyQuaternion(head.orientation);
    for (let distance = sampleSpacing; distance <= length + sampleSpacing; distance += sampleSpacing) {
      const position = head.position.clone().addScaledVector(back, distance);
      from.copy(position).addScaledVector(head.up, height);
      to.copy(position).addScaledVector(head.up, -2 * height);
      if (surface.cast(from, to, hit)) position.copy(hit).addScaledVector(head.up, height);
      trail.push({ position, up: head.up.clone() });
    }
    directions.forEach((direction) => direction.set(0, 0, 1).applyQuaternion(head.orientation));
    place(1);
  };

  const follow = (dt: number): void => {
    const newest = trail[0];
    if (trail.length === 0 || newest!.position.distanceTo(head.position) >= sampleSpacing) {
      trail.unshift({ position: head.position.clone(), up: head.up.clone() });
      // enough for the whole body even on a winding path
      trail.length = Math.min(trail.length, Math.ceil((2 * length) / sampleSpacing) + 2);
    }
    place(dampShare(FOLLOW_RATE, dt));
    lowered += dt;
    hold();
  };

  const lower = (): void => {
    nodes.forEach(({ position, orientation, up }, i) => {
      raised[i]!.position.copy(position);
      raised[i]!.orientation.copy(orientation);
      raised[i]!.up.copy(up);
    });
    reset();
    lowered = 0;
    hold();
  };

  const shift = (x: number, z: number): void => {
    for (const { position } of [...trail, ...nodes.slice(1), ...raised]) {
      position.x -= x;
      position.z -= z;
    }
  };

  return { nodes, isRigid, offsets, reset, follow, lower, isLowering, shift };
}
