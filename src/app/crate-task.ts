/** A crate in the demo: one with hands walks up to it, picks it up, carries it and puts it down; loose it falls. */
import { Quaternion, type Vector3 } from 'three';
import type { MoveInput } from '../core/move-input';
import type { Crate } from '../shared/crate';
import type { createLooseThing } from './loose-thing';
import { WORLD_UP, wrapAngle } from '../core/math';
import type { Carrier } from './actor';

/** meters its position is behind the middle of the crate it takes, and how close to that spot is close enough */
const STAND = 0.04;
const NEAR = 0.07;
/** radians off the crate's face it may stand */
const SQUARE = 0.1;
/** how far ahead of itself a new crate is set, meters */
const AHEAD = 1.2;
/** meters one must be away before a crate it set down is solid again, so it is not lifted onto it */
const CLEAR = 0.9;
/** meters above the ground under it from which it still has to fall; an obstacle under it holds it too */
const DROPPED = 0.03;
/** share of its pace left with a crate in its arms */
const LOADED = 0.55;

/** the way to the spot before `thing` facing `way`, as a move input; `isThere` once it stands there */
export function approach({ position, heading }: Pick<Carrier, 'position' | 'heading'>, thing: Vector3, way: number): { input: MoveInput; isThere: boolean } {
  const dx = thing.x - Math.sin(way) * STAND - position.x;
  const dz = thing.z - Math.cos(way) * STAND - position.z;
  const far = Math.hypot(dx, dz);
  const isThere = far < NEAR && Math.abs(wrapAngle(way - heading)) < SQUARE;
  const pace = isThere || far < NEAR ? 0 : Math.min(1, 0.3 + far) / far;
  return { isThere, input: { x: dx * pace, z: dz * pace, facing: { x: Math.sin(way), z: Math.cos(way) }, isFacingView: true, isArmed: true } };
}

export function createCrateTask(
  crate: Crate,
  groundAt: (x: number, z: number) => number,
  /** its body in the physics while no hands and no errand have it */
  body: ReturnType<typeof createLooseThing>,
) {
  let isWanted = false;
  let isPlaced = false;
  const turn = new Quaternion();

  return {
    crate,
    get isPlaced() {
      return isPlaced;
    },
    /** sets it on the ground ahead of one at `position` heading `heading` */
    place(position: Vector3, heading: number): void {
      const x = position.x + Math.sin(heading) * AHEAD;
      const z = position.z + Math.cos(heading) * AHEAD;
      crate.position.set(x, groundAt(x, z) + crate.size[1] / 2, z);
      crate.yaw = heading;
      isWanted = false;
      isPlaced = true;
      body.take();
    },
    /** the key: go and pick it up, or put it down */
    toggle(carrier: Carrier): void {
      if (carrier.phase === 'carry') carrier.putDown();
      else if (carrier.phase === 'idle') isWanted = !isWanted;
    },
    /** what moves the carrier this tick: the keys, or the way to the crate it is after */
    steer(input: MoveInput, carrier: Carrier): MoveInput {
      if (carrier.phase !== 'idle') {
        isWanted = false;
        const busy = carrier.phase === 'carry' ? LOADED : 0;
        return { ...input, x: input.x * busy, z: input.z * busy, isSprinting: false };
      }
      if (!isWanted) return input;
      if (input.x !== 0 || input.z !== 0) {
        isWanted = false;
        return input;
      }
      // from the nearer of its two faces
      const { position } = carrier;
      const isBehind = (position.x - crate.position.x) * Math.sin(crate.yaw) + (position.z - crate.position.z) * Math.cos(crate.yaw) <= 0;
      const step = approach(carrier, crate.position, isBehind ? crate.yaw : crate.yaw + Math.PI);
      if (step.isThere) {
        isWanted = false;
        carrier.lift(crate);
      }
      return step.input;
    },
    /** after the step: solid and falling unless held, about to be taken or just set down beside `holder` */
    update(isHeld: boolean, holder: Vector3): void {
      if (isHeld) {
        body.take();
        return;
      }
      if (body.isLoose) {
        body.update();
        crate.position.copy(body.position);
        crate.yaw = 2 * Math.atan2(body.turn.y, body.turn.w);
      }
      const isFalling = crate.position.y > groundAt(crate.position.x, crate.position.z) + crate.size[1] / 2 + DROPPED || !body.isStill;
      const isNear = Math.hypot(holder.x - crate.position.x, holder.z - crate.position.z) < CLEAR;
      if (!isFalling && (isWanted || (!body.isLoose && isNear))) body.take();
      else if (!body.isLoose) body.release(crate.position, turn.setFromAxisAngle(WORLD_UP, crate.yaw));
    },
    shift(x: number, z: number): void {
      crate.position.x -= x;
      crate.position.z -= z;
      body.shift(x, z);
    },
  };
}
