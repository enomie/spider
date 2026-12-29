/** Going over surfaces: turns and drives the body path at the pace the paws allow, and sets the footwork its gait. */
import { MathUtils, Vector3 } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import type { createCharge } from '../charge';
import { cadenceFor, legPhase } from '../gait';
import { onSurface, returnToWorld, turnToward } from '../control-frame';
import type { MoveInput } from '../move-input';
import type { BodyFrame } from './body-frame';
import type { createBodyPath } from './body-path';
import type { createFootwork } from './footwork';
import { mixGaits, type GaitState } from './gait-state';
import { FLOOR, RADIANS } from './locomotion-axes';
import { NAMES } from './rig';

/** how hard it brakes before a paw it has to wait for, meters per second squared */
/** furthest a paw lands ahead by its stance, share of its leg */
const LEAD = 0.25;
const BRAKE = 3;
/** in the order of the paws */
export const PAW_PHASES = NAMES.map((name) => legPhase(name.startsWith('front') ? 0 : 1, name.endsWith('Right'), 2));
export interface WalkOptions {
  animal: AnimalMotion;
  path: ReturnType<typeof createBodyPath>;
  footwork: ReturnType<typeof createFootwork>;
  body: BodyFrame;
  state: GaitState;
  charge: ReturnType<typeof createCharge>;
  /** it lost its hold and drops, moving at `velocity` */
  drop: (velocity: Vector3, travel: Vector3) => void;
}

export function createWalk({ animal, path, footwork, body, state, charge, drop }: WalkOptions) {
  const { forward, up } = body;
  const ramp = (value: number, [from, to]: readonly [number, number]) => MathUtils.smoothstep(value, from, to);
  const wanted = new Vector3();
  const fallVelocity = new Vector3();
  return (dt: number, input: MoveInput): void => {
    const strength = Math.min(1, Math.hypot(input.x, input.z));
    const { front } = path;
    onSurface(wanted, input, state.control, front.up);
    let turned = 0;
    if (strength > 0 && wanted.lengthSq() > 1e-6) {
      turned = turnToward(front.forward, wanted, front.up, animal.mover.turnRate, dt);
      path.turn(turned);
    }
    // landing, the paws come down narrow: the curve takes them out only once all are down
    const tightness = body.settle === null ? Math.min(1, Math.abs(turned) / (animal.mover.turnRate * RADIANS * dt)) : 0;
    state.curving += (tightness - state.curving) * Math.min(1, 6 * dt);
    // the shoulders set the pace: once they are over a ledge it walks on
    const isSteep = path.front.up.y < FLOOR;
    const flat = state.isSprinting ? state.runSpeed : animal.walk.speed;
    const isPulling = state.isSprinting || footwork.isHooked(path.front);
    const fastest = isSteep ? (isPulling ? animal.mover.climbSprintSpeed : animal.mover.climbSpeed) : flat;
    // slower and slower toward where a paw would tear off, so it comes to wait there without a jolt
    const room = footwork.room(path.front, path.rear, path.front.forward);
    const goal = Math.min(charge.isHeld && !strength ? 0 : strength * fastest, Math.sqrt(2 * BRAKE * room));
    const most = (state.isSprinting ? animal.run.acceleration : animal.walk.acceleration * 2) * dt;
    state.movingSpeed += MathUtils.clamp(goal - state.movingSpeed, -Math.max(most, BRAKE * dt), most);
    if (isSteep) state.movingSpeed = Math.min(state.movingSpeed, fastest);
    path.move(Math.min(state.movingSpeed * dt, room));
    // the held direction goes along with the surface; on the floor it is the world's again
    state.control.premultiply(state.carried.clone().invert().premultiply(path.tilt));
    state.carried.copy(path.tilt);
    returnToWorld(state.control, path.front.up, dt);

    const gait = {
      ...animal.walk.gait,
      swingFraction: mixGaits(state.blend, (i) => animal.gaits[i]!.swingFraction),
      stepHeight: mixGaits(state.blend, (i) => animal.gaits[i]!.stepHeight),
      maxStride: animal.mover.maxStride,
    };
    const isMoving = state.movingSpeed > 0.02 || Math.abs(turned) > 1e-3;
    const cadence = cadenceFor(gait, state.movingSpeed);
    if (isMoving || footwork.isAstray() || footwork.feet.some((foot) => foot.isSwinging)) state.cycle += cadence * dt;
    footwork.update(dt, path.front, path.rear, {
      cycle: state.cycle, phases: PAW_PHASES, gait, cadence, speed: state.movingSpeed, isMoving, isSprinting: state.isSprinting,
      // a paw touches down half the way it will stand ahead, or it trails behind
      // but no further than its shortest leg comfortably reaches
      stance: Math.min((1 - gait.swingFraction) / cadence, (2 * LEAD * Math.min(...footwork.feet.map((foot) => foot.definition.length))) / Math.max(state.movingSpeed, 1e-3)),
      curving: state.curving * MathUtils.lerp(animal.mover.turnSpread.still, 1, ramp(state.movingSpeed, [0, animal.mover.turnSpread.fullSpeed])),
    });

    state.unsupported = path.isSupported() ? 0 : state.unsupported + dt;
    if (state.unsupported > animal.mover.fallAfter) {
      fallVelocity.copy(forward).multiplyScalar(state.movingSpeed * 0.3);
      drop(fallVelocity, forward.clone().setY(0).lengthSq() > 0.01 ? forward.clone().setY(0).normalize() : up.clone().negate().setY(0).normalize());
    }
  };
}
