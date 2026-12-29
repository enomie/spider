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

const UP = new Vector3(0, 1, 0);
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

/** where hips, hands and feet are at the end of a part of the climb; places are meters ahead of and above the edge */
interface Key {
  seconds: number;
  hip: readonly [ahead: number, above: number];
  feet: readonly [left: readonly [number, number], right: readonly [number, number]];
  /** how far the hands are on the ledge, 0..1, how far the trunk leans, degrees, and how far the knees turn out */
  hands: number;
  lean: number;
  splay: number;
}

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
  let keys: Key[] = [];
  let index = 0;
  let time = 0;
  const start = { hands: 0, lean: 0, splay: 0 };
  const hands = [1, -1].map(() => createHold(surface, girdle, 0.02, settings.reach, height * 1.5));
  const now = { hands: 0, lean: 0, splay: 0 };

  /** a ledge ahead of `position` that it can get onto */
  const find = (position: Vector3, forward: Vector3): Ledge | null => {
    let nearest = Infinity;
    const face = new Vector3();
    for (let rise = settings.lowest; rise <= settings.highest; rise += SAMPLE) {
      from.copy(position).addScaledVector(UP, rise);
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
    from.copy(edge).addScaledVector(into, 0.15).addScaledVector(UP, 0.05);
    if (surface.cast(from, to.copy(from).addScaledVector(UP, settings.headroom), hit)) return null;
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

  const plan = ({ rise, thickness }: Ledge): Key[] => {
    // from as high as its hands reach the edge
    const hang = Math.max(height - rise, -settings.hang);
    const high = MathUtils.clamp(rise / settings.highest, 0.4, 1);
    const up: Key[] = [
      { seconds: 0.4, hip: [-0.3, hang], feet: [[-0.2, hang - height], [-0.2, hang - height]], hands: 1, lean: 5, splay: 0 },
      { seconds: 0.8 * high, hip: [-0.24, 0.08], feet: [[-0.14, -0.72], [-0.18, -0.78]], hands: 1, lean: 30, splay: 0 },
      { seconds: 0.45, hip: [-0.08, 0.34], feet: [[0.12, 0.03], [-0.16, -0.45]], hands: 1, lean: 50, splay: 1 },
    ];
    if (thickness === null) {
      return [
        ...up,
        { seconds: 0.4, hip: [0.22, 0.62], feet: [[0.22, 0.03], [0.02, 0.2]], hands: 0.4, lean: 35, splay: 0.5 },
        { seconds: 0.4, hip: [0.4, height], feet: [[0.42, 0.03], [0.4, 0.03]], hands: 0, lean: 0, splay: 0 },
      ];
    }
    return [
      ...up,
      { seconds: 0.45, hip: [thickness / 2, 0.42], feet: [[thickness + 0.15, 0.1], [thickness / 2, 0.15]], hands: 1, lean: 40, splay: 1 },
      { seconds: 0.35, hip: [thickness + 0.35, 0.2], feet: [[thickness + 0.4, -0.55], [thickness + 0.25, -0.3]], hands: 0, lean: 10, splay: 0 },
    ];
  };

  const side = new Vector3();
  /** the place `ahead` of and `above` the edge, `across` to the left */
  const place = ([ahead, above]: readonly [number, number], across: number, out: Vector3): Vector3 => {
    const { edge, forward } = ledge!;
    side.crossVectors(UP, forward);
    return out.copy(edge).addScaledVector(forward, ahead).addScaledVector(UP, above).addScaledVector(side, across);
  };

  const keep = (): void => {
    Object.assign(start, now);
  };

  const grip = (i: number, out: Vector3): Vector3 => place([0.01, 0.02], (i === 0 ? 1 : -1) * settings.grip, out);

  const goal = new Vector3();
  const planned = new Vector3();
  const held = new Vector3();
  /** the hips from where hands and feet hold them: toward `key`, as far off its supports as planned there */
  const follow = (key: Key, feet: readonly Vector3[], left: number, dt: number): void => {
    const weight = 2 + 2 * key.hands;
    planned.set(0, 0, 0);
    held.set(0, 0, 0);
    hands.forEach((hand, i) => {
      planned.addScaledVector(grip(i, goal), key.hands / weight);
      held.addScaledVector(hand.point, key.hands / weight);
      planned.addScaledVector(feet[i]!, 1 / weight);
      held.addScaledVector(footwork.feet[i]!.point, 1 / weight);
    });
    girdle.point.lerp(place(key.hip, 0, goal).sub(planned).add(held), dt / (left + dt));
  };
  const feet = [new Vector3(), new Vector3()];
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
      keys = plan(found);
      index = 0;
      time = 0;
      girdle.forward.copy(found.forward);
      side.crossVectors(UP, found.forward);
      // the hands leave from beside the hips for the edge
      hands.forEach((hand, i) => {
        hand.point.copy(girdle.point).addScaledVector(side, (i === 0 ? 1 : -1) * 0.25);
        hand.move(grip(i, goal), UP, keys[0]!.seconds);
      });
      keep();
    },
    /** one tick; returns how it ends once it has: standing on top, or dropping behind */
    step(dt: number): 'stands' | 'drops' | null {
      const key = keys[index]!;
      const isNew = time === 0;
      time += dt;
      const share = MathUtils.smoothstep(time / key.seconds, 0, 1);
      hands.forEach((hand, i) => hand.step(dt, grip(i, goal), UP));
      footwork.feet.forEach((_, i) => {
        const across = (i === 0 ? 1 : -1) * (0.1 + 0.12 * key.splay);
        footwork.reach(dt, i, girdle, place(key.feet[i]!, across, feet[i]!), isNew, key.seconds);
      });
      follow(key, feet, Math.max(0, key.seconds - time), dt);
      for (const name of ['hands', 'lean', 'splay'] as const) now[name] = MathUtils.lerp(start[name], key[name], share);
      if (time < key.seconds) return null;
      keep();
      time = 0;
      if (++index < keys.length) return null;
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
