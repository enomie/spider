/**
 * Mantling: with a ledge ahead it reaches up, pulls itself onto it by its hands, brings a leg up and stands; a thin
 * wall it goes over instead, to drop down behind.
 */
import { MathUtils, Vector3 } from 'three';
import type { Surface } from '../surface';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { Girdle } from './body-path';
import type { createFootwork } from './footwork';
import { createHold } from './upright-hold';
import { WORLD_UP } from '../math';

/** spacing of the looks for a face ahead, meters */
const SAMPLE = 0.1;

export interface Ledge {
  /** the edge straight ahead */
  edge: Vector3;
  /** into the face, level */
  forward: Vector3;
  /** of the top over the ground it starts from */
  rise: number;
  /** how far the top reaches if it is thin enough to go over, else null */
  thickness: number | null;
}

/** where limbs go, meters ahead of and above the edge; a limb not named stays where it holds */
interface Move {
  feet?: readonly [left: Spot, right: Spot];
  /** they let go */
  isLettingGo?: boolean;
}
type Spot = readonly [ahead: number, above: number];

/** fastest the arms and legs move the hips, meters per second, and the pose values change, per second */
const PULL_SPEED = 1.2;
const POSE_RATE = 4;

export interface MantleOptions {
  surface: Surface;
  footwork: ReturnType<typeof createFootwork>;
  /** the hips */
  girdle: Girdle;
  /** of the hips over the ground, standing */
  height: number;
}

export function createMantle({ surface, footwork, girdle, height }: MantleOptions) {
  const settings = HUMANOID_MOTION.mantle;
  const from = new Vector3();
  const to = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();

  let ledge: Ledge | null = null;
  let moves: Move[] = [];
  let index = 0;
  let isNew = true;
  /** whether the hands have a hold of the ledge */
  let isHolding = false;
  const hands = [1, -1].map(() => createHold(surface, girdle, 0.02, settings.reach, height * 1.5));
  const spots: [Spot, Spot] = [[0, 0], [0, 0]];
  const now = { hands: 0, lean: 0, splay: 0 };

  /** a ledge ahead of `position` that it can get onto */
  const find = (position: Vector3, forward: Vector3): Ledge | null => {
    let nearest = Infinity;
    const face = new Vector3();
    for (let rise = settings.lowest; rise <= settings.highest; rise += SAMPLE) {
      from.copy(position).addScaledVector(WORLD_UP, rise);
      if (!surface.cast(from, to.copy(from).addScaledVector(forward, settings.reach), hit, normal)) continue;
      const distance = from.distanceTo(hit);
      // square on to it
      if (distance < nearest && -normal.dot(forward) > 0.8) {
        nearest = distance;
        face.copy(normal).setY(0).normalize();
      }
    }
    if (nearest === Infinity) return null;
    const into = face.clone().negate();
    const edge = position.clone().addScaledVector(forward, nearest);
    const topAt = (ahead: number): number | null => {
      from.copy(edge).addScaledVector(into, ahead).setY(position.y + settings.highest + 0.3);
      return surface.cast(from, to.copy(from).setY(position.y - 1), hit, normal) ? hit.y : null;
    };
    const top = topAt(0.05);
    if (top === null || normal.y < 0.9) return null;
    const rise = top - position.y;
    if (rise < settings.lowest || rise > settings.highest) return null;
    edge.y = top;
    // room to get up there
    from.copy(edge).addScaledVector(into, 0.15).addScaledVector(WORLD_UP, 0.05);
    if (surface.cast(from, to.copy(from).addScaledVector(WORLD_UP, settings.headroom), hit)) return null;
    let thickness: number | null = null;
    for (let ahead = SAMPLE; ahead <= settings.thin + SAMPLE; ahead += SAMPLE) {
      const behind = topAt(ahead);
      if (behind === null || behind < top - 0.3) {
        thickness = ahead;
        break;
      }
    }
    return { edge, forward: into, rise, thickness };
  };

  const plan = ({ thickness }: Ledge): Move[] => {
    // the hands take hold, then it pulls itself up, feet against the face
    const up: Move[] = [{}, { feet: [[-0.14, -0.72], [-0.18, -0.78]] }];
    if (thickness === null) {
      return [...up, { feet: [[0.12, 0.03], [-0.16, -0.45]] }, { feet: [[0.22, 0.03], [0.2, 0.03]] },
        { feet: [[0.42, 0.03], [0.4, 0.03]], isLettingGo: true }];
    }
    return [...up, { feet: [[thickness / 2, 0.03], [-0.16, -0.45]] }, { feet: [[thickness / 2, 0.03], [thickness + 0.25, -0.3]] },
      { feet: [[thickness + 0.4, -0.55], [thickness + 0.25, -0.3]], isLettingGo: true }];
  };

  const side = new Vector3();
  /** the place `ahead` of and `above` the edge, `across` to the left */
  const place = ([ahead, above]: readonly [number, number], across: number, out: Vector3): Vector3 => {
    const { edge, forward } = ledge!;
    side.crossVectors(WORLD_UP, forward);
    return out.copy(edge).addScaledVector(forward, ahead).addScaledVector(WORLD_UP, above).addScaledVector(side, across);
  };

  const grip = (i: number, out: Vector3): Vector3 => place([0.01, 0.02], (i === 0 ? 1 : -1) * settings.grip, out);

  const goal = new Vector3();
  const rel = new Vector3();
  /**
   * Where the hands and feet hold the hips: over the middle of what holds, as high as the arms push them or as the feet on
   * top carry them.
   */
  const carry = (out: Vector3): { onTop: number; isThere: boolean } => {
    const { edge, forward, thickness } = ledge!;
    let [ahead, onTop, beyond, count] = [0, 0, 0, 0];
    const add = (point: Vector3): void => {
      ahead += rel.subVectors(point, edge).dot(forward);
      count++;
    };
    for (const { point } of footwork.feet) {
      add(point);
      if (point.y > edge.y - 0.05) onTop++;
      else if (thickness !== null && rel.subVectors(point, edge).dot(forward) > thickness) beyond++;
    }
    if (isHolding) for (const { point } of hands) add(point);
    ahead /= count;
    if (!onTop && !beyond) ahead = Math.min(ahead, -0.25);
    const above = beyond ? 0.3 : !isHolding ? height : onTop === 2 ? 0.55 : onTop ? 0.34 : 0.08;
    out.copy(edge).addScaledVector(forward, ahead);
    out.y = edge.y + above;
    return { onTop, isThere: girdle.point.distanceTo(out) < 0.03 };
  };
  return {
    find,
    get ledge() {
      return ledge;
    },
    /** how far the hands are on the ledge, the trunk leans and the knees turn out */
    get state(): Readonly<typeof now> {
      return now;
    },
    /** where the hand on side `sign` (1 left) holds */
    handAt(sign: number, out: Vector3): Vector3 {
      return out.copy(hands[sign > 0 ? 0 : 1]!.point);
    },
    /** `from` is how it holds already, as it comes off a wall */
    start(found: Ledge, from: Partial<typeof now> = { hands: 0, lean: 0, splay: 0 }): void {
      Object.assign(now, from);
      ledge = found;
      moves = plan(found);
      index = 0;
      isNew = true;
      isHolding = false;
      girdle.forward.copy(found.forward);
      side.crossVectors(WORLD_UP, found.forward);
      // the hands leave from beside the hips for the edge
      hands.forEach((hand, i) => {
        hand.point.copy(girdle.point).addScaledVector(side, (i === 0 ? 1 : -1) * 0.25);
        hand.move(grip(i, goal), WORLD_UP, HUMANOID_MOTION.climb.swingTime);
      });
      footwork.feet.forEach(({ point }, i) => {
        const at = rel.subVectors(point, found.edge);
        spots[i] = [at.dot(found.forward), at.y];
      });
    },
    /** one tick; returns how it ends once it has: standing on top, or dropping behind */
    step(dt: number): 'stands' | 'drops' | null {
      const move = moves[index]!;
      const seconds = HUMANOID_MOTION.climb.swingTime;
      let isMoving = false;
      hands.forEach((hand, i) => {
        hand.step(dt, grip(i, goal), WORLD_UP);
        isMoving ||= hand.isMoving;
      });
      if (!isMoving) isHolding = !move.isLettingGo;
      footwork.feet.forEach((_, i) => {
        const spot = move.feet?.[i] ?? spots[i]!;
        const across = (i === 0 ? 1 : -1) * (0.1 + 0.12 * now.splay);
        const isNewSpot = isNew && spot !== spots[i];
        spots[i] = spot;
        footwork.reach(dt, i, girdle, place(spot, across, goal), isNewSpot, seconds);
        isMoving ||= footwork.feet[i]!.isSwinging;
      });
      isNew = false;
      // until the hands have the edge it stays where it is
      const target = new Vector3().copy(girdle.point);
      const hasHold = index > 0 || !hands.some((hand) => hand.isMoving);
      const { onTop, isThere } = hasHold ? carry(target) : { onTop: 0, isThere: false };
      girdle.point.add(target.sub(girdle.point).clampLength(0, PULL_SPEED * dt));
      const wanted = {
        hands: isHolding || !hasHold ? 1 : 0, lean: !isHolding ? 0 : onTop ? 45 : 20 * Number(hasHold), splay: isHolding && onTop === 1 ? 1 : 0,
      };
      now.hands += MathUtils.clamp(wanted.hands - now.hands, -POSE_RATE * dt, POSE_RATE * dt);
      now.splay += MathUtils.clamp(wanted.splay - now.splay, -POSE_RATE * dt, POSE_RATE * dt);
      now.lean += MathUtils.clamp(wanted.lean - now.lean, -45 * POSE_RATE * dt, 45 * POSE_RATE * dt);
      if (isMoving || !isThere) return null;
      isNew = true;
      if (++index < moves.length) return null;
      const end = ledge!.thickness === null ? 'stands' : 'drops';
      ledge = null;
      return end;
    },
    shift(x: number, z: number): void {
      for (const hand of hands) hand.shift(x, z);
      for (const point of [ledge?.edge]) {
        if (!point) continue;
        point.x -= x;
        point.z -= z;
      }
    },
  };
}
