/** What every movement of a skeleton animal offers, however many legs it stands on. */
import type { createCarry } from './carry';
import type { createDraw } from './draw';
import type { GaitStyle } from '../../shared/skeleton/gait-style';
import type { Vector3 } from 'three';
import type { MoveInput } from '../move-input';
import type { Footstep } from '../footstep-plan';
import type { Paw } from './locomotion';
import type { HeldPlace, Holding } from './grip-pose';
import type { JointAngles, SegmentPose } from '../../shared/skeleton/segment-types';

export interface Walker {
  /** the trunk, at the height the legs carry it, or the ground under the hips */
  readonly position: Readonly<Vector3>;
  /** the middle of the body */
  readonly center: Readonly<Vector3>;
  /** radians from forward toward left */
  readonly heading: number;
  readonly isAirborne: boolean;
  /** of one on four paws */
  readonly paws?: readonly Paw[];
  /** the footholds planned ahead, of one that plans them */
  readonly footsteps?: readonly Footstep[];
  pose(posed?: JointAngles): SegmentPose[];
  update(dt: number, input: MoveInput): void;
  /** something to look at while it stands; null for none, to look around */
  look(point: Vector3 | null): void;
  /** ducks or stands up; only an upright one does */
  toggleDuck?(): void;
  /** whether it may go upright; only one that can go either way */
  setUpright?(isAllowed: boolean): void;
  /** from all fours onto the hind legs or back; false where it does not stand on the ground, so nothing happens */
  toggleUpright?(): boolean;
  /** how far one on four paws is reared up, 0..1 */
  readonly upright?: number;
  startUpright?(elevation: number): void;
  /** holds the jump key: builds up power */
  charge(): void;
  cancelCharge(): void;
  /** lets go of the jump key: jumps onto the target, or as far toward it as it can */
  release(point?: Vector3 | null, normal?: Vector3): void;
  /** leaves a wall or ceiling and drops */
  letGo(): void;
  canJump(point: Vector3, normal: Vector3): boolean;
  /** whether it has hit something hard enough to go limp since last asked */
  takeImpact(): boolean;
  /** goes on from the pose a body got up to, see `takeover.ts` */
  takeOver(stood: readonly SegmentPose[]): void;
  /** the floating origin moved by (x, z) */
  shift(x: number, z: number): void;
  /** what its walk has of its own; see docs/GAIT_STYLE.md */
  setGaitStyle?(style: GaitStyle): void;
  /** how much the back and upper body move: 0 stiff, 1 as meant */
  setBackMotion(amount: number): void;
  /** takes something in hand and aims it, or puts it away with null; only one that stands risen holds it */
  hold?(holding: Holding | null): void;
  /** picks up, carries and puts down a crate; only one with hands for it */
  /** drawing, stowing and taking up weapons */
  readonly draw?: Pick<ReturnType<typeof createDraw>, 'take' | 'reset' | 'keep' | 'phase' | 'item' | 'mounted'>;
  readonly carry?: Pick<ReturnType<typeof createCarry>, 'lift' | 'putDown' | 'drop' | 'phase' | 'isHeld' | 'crate'>;
  /** where what is held lies, null with nothing in hand */
  readonly held?: HeldPlace | null;
  /** meters per second when sprinting */
  setRunSpeed(value: number): void;
}
