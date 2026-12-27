/** Jumping: charge, push off, a ballistic flight with the paws posed, and the landing. */
import { Vector3 } from 'three';
import { jumpPathPoint, planJumpPath, type JumpPath } from '../../core/jump';
import type { Surface } from '../../core/surface';
import { GRAVITY } from '../../shared/constants';
import { TIGER_JUMP } from '../shared/tiger-jump';

const RADIANS = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const LATERAL = new Vector3(1, 0, 0);

export type Sight = Pick<Surface, 'cast' | 'distanceTo'>;

export interface JumpingPaw {
  name: 'frontLeft' | 'frontRight' | 'hindLeft' | 'hindRight';
  isFront: boolean;
  rest: { x: number; z: number; height: number };
  point: Vector3;
  isSwinging: boolean;
  progress: number;
}

export interface Jumper {
  paws: readonly JumpingPaw[];
  /** root joint: at the hips */
  position: Vector3;
  /** root height over the ground it stands on, and how far ahead of it the middle of the body is */
  height: number;
  middle: number;
  sight: Sight;
  groundAt(x: number, z: number, from: number): number;
}

export interface Jump {
  phase: 'push' | 'flight';
  time: number;
  path: JumpPath;
  from: Vector3;
  heading: [from: number, to: number];
  lifted: Vector3[];
  landing: Vector3[];
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** paw place for a body whose root is at `root`, turned by `heading` and `pitch`: offsets in body space */
function inBody(root: Vector3, heading: number, pitch: number, x: number, y: number, z: number): Vector3 {
  return new Vector3(x, y, z).applyAxisAngle(LATERAL, pitch).applyAxisAngle(UP, heading).add(root);
}

/** the jump to `target`, or null where the tiger cannot get with this much power */
export function planJump(
  jumper: Jumper,
  heading: number,
  target: Vector3,
  power: number,
  runSpeed: number,
): Jump | null {
  const { distance, climb, speed, runUp, clearance, push } = TIGER_JUMP;
  const { position, middle, height, sight } = jumper;
  const center = position.clone().add(new Vector3(Math.sin(heading) * middle, 0, Math.cos(heading) * middle));
  const [dx, dz] = [target.x - center.x, target.z - center.z];
  const ground = Math.hypot(dx, dz);
  if (ground < distance[0] || ground > distance[1] || target.y + height - center.y > climb) return null;
  const toward = heading + Math.atan2(Math.sin(Math.atan2(dx, dz) - heading), Math.cos(Math.atan2(dx, dz) - heading));

  // every paw needs ground near the height aimed at
  const landing = jumper.paws.map((paw) => {
    const ahead = paw.rest.z - middle;
    const x = target.x + paw.rest.x * Math.cos(toward) + ahead * Math.sin(toward);
    const z = target.z + ahead * Math.cos(toward) - paw.rest.x * Math.sin(toward);
    return new Vector3(x, jumper.groundAt(x, z, target.y) + paw.rest.height, z);
  });
  if (landing.some((point, i) => Math.abs(point.y - jumper.paws[i]!.rest.height - target.y) > 0.6)) return null;

  const from = center
    .clone()
    .add(new Vector3(Math.sin(toward) * push.ahead, push.up, Math.cos(toward) * push.ahead));
  const to = target.clone().setY(target.y + height);
  const fastest = speed[0] + (speed[1] - speed[0]) * power + runUp * runSpeed;
  const path = planJumpPath(sight, from, to, fastest, clearance);
  if (!path) return null;
  return {
    phase: 'push',
    time: 0,
    path,
    from: center,
    heading: [heading, toward],
    lifted: jumper.paws.map((paw) => paw.point.clone()),
    landing,
  };
}

/**
 * One tick of a jump: moves the body and the paws. Returns heading and pitch, and on touch down the speeds it landed
 * with.
 */
export function updateJump(jumper: Jumper, jump: Jump, dt: number) {
  const { push, air, touch, pitch: mostPitch } = TIGER_JUMP;
  const { position, middle, height, paws } = jumper;
  const { path, lifted, landing } = jump;
  jump.time += dt;
  if (jump.phase === 'push' && jump.time >= push.time) {
    jump.phase = 'flight';
    jump.time -= push.time;
  }
  const share = jump.phase === 'push' ? jump.time / push.time : Math.min(1, jump.time / path.duration);
  const flown = jump.phase === 'push' ? 0 : share;

  const center = new Vector3();
  if (jump.phase === 'push') center.lerpVectors(jump.from, path.from, share * share);
  else jumpPathPoint(path, flown * path.duration, center);
  const level = Math.hypot(path.velocity.x, path.velocity.z);
  const rising = path.velocity.y - GRAVITY * flown * path.duration;
  const along = Math.max(-mostPitch, Math.min(mostPitch, Math.atan2(rising, level) / RADIANS));
  // noses up on the way up, and levels out to land
  const pitch = -along * RADIANS * (jump.phase === 'push' ? share : 1 - smooth(0.7, 1, flown));
  const [before, after] = jump.heading;
  const heading = before + (after - before) * (jump.phase === 'push' ? 0.5 * share : 0.5 + 0.5 * smooth(0, 0.4, flown));
  position.set(
    center.x - Math.sin(heading) * middle,
    center.y + Math.sin(pitch) * middle,
    center.z - Math.cos(heading) * middle,
  );

  paws.forEach((paw, i) => {
    const under = paw.rest.height - height;
    const posed = ([ahead, up]: readonly [number, number]) =>
      inBody(position, heading, pitch, paw.rest.x, under + up, paw.rest.z + ahead);
    const down = touch[paw.isFront ? 'front' : 'hind'];
    if (jump.phase === 'push') {
      // the hind legs stay and stretch, the front paws come up
      paw.isSwinging = paw.isFront;
      if (paw.isFront) paw.point.lerpVectors(lifted[i]!, posed(air.front), smooth(0, 1, share));
    } else if (flown >= down) {
      paw.point.copy(landing[i]!);
      paw.isSwinging = false;
    } else {
      paw.isSwinging = true;
      const flying = paw.isFront
        ? posed(air.front)
        : posed(air.hindTrail).lerp(posed(air.hindTuck), smooth(0.3, 0.65, flown));
      const leaving = paw.isFront ? posed(air.front) : lifted[i]!.clone().lerp(flying, smooth(0, 0.25, flown));
      paw.point.copy(leaving).lerp(landing[i]!, smooth(down - 0.3, down, flown));
    }
    paw.progress = 0;
  });

  const isDown = jump.phase === 'flight' && share >= 1;
  return { heading, pitch, impact: isDown ? { falling: Math.max(0, -rising), level } : null };
}
