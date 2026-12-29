import { MathUtils, Quaternion, Vector3 } from 'three';
import type { CreatureDefinition } from '../../shared/creature-definition';
import type { BodyChain } from '../body-chain';
import type { LegChain } from '../leg-solver';
import type { LegPose } from './types';
import { isFrontPair } from '../limb';
import { createStepTurn, legPhase, type StepTurn } from '../gait';

/** steps a standing leg may take to get comfortable; then it rests, or footholds and body chase each other */
const SETTLE_STEPS = 2;
/** leg pairs that decide where up is and how high the lead body node sits */
const HEAD_PAIRS = 4;

export interface Leg {
  chain: LegChain;
  /** body node whose motion the leg follows: the head for rigid nodes */
  frame: number;
  /** rest point and mount relative to that frame */
  rest: Vector3;
  anchor: Vector3;
  isHeadLeg: boolean;
  /** ahead of the middle of the head legs, in the direction of travel */
  isLeading: boolean;
  /** longest distance from mount to foot */
  span: number;
  phase: number;
  angles: number[];
  /** foot position at liftoff, relative to the rest point, in body space */
  liftoff: Vector3;
  /** the standing foot in the space of its frame, as of the latest tick it stood */
  held: Vector3;
  /** where the probe currently finds ground for this leg */
  foothold: Vector3;
  normal: Vector3;
  /** where the swing is heading: follows the foothold, but never leaps after it */
  swingEnd: Vector3;
  /** its turns to step, and of the swing under way the cycles done and to take */
  turn: StepTurn;
  swung: number;
  swingCycles: number;
  /** its swing runs on its own time, not by its place in the cycle */
  isTimed: boolean;
  /** the swing time is over but the foot has not arrived */
  isLate: boolean;
  hasGround: boolean;
  isOnGround: boolean;
  /** its body node is still coming down from a landing */
  isRaised: boolean;
  /** surface direction under the planted foot */
  plantedNormal: Vector3;
  /** how often it may still step while the creature stands */
  settleSteps: number;
  /** `age` at the latest cut */
  cutAt: number;
  state: LegPose;
}

export function createLegs(definition: CreatureDefinition, chain: BodyChain): Leg[] {
  return definition.legs.flatMap((pair, pairIndex) =>
    ([1, -1] as const).map((side, i) => {
      const [x, y, z] = pair.mount;
      const theta = side * MathUtils.degToRad(pair.heading);
      const isRigid = chain.isRigid[pair.bodyNode]!;
      const behind = isRigid ? chain.offsets[pair.bodyNode]! : 0;
      return {
        frame: isRigid ? 0 : pair.bodyNode,
        anchor: new Vector3(x * side, y, z - behind),
        isHeadLeg: pairIndex < HEAD_PAIRS,
        isLeading: false,
        rest: new Vector3(
          x * side + Math.sin(theta) * pair.reach,
          -definition.stanceHeight,
          z - behind + Math.cos(theta) * pair.reach,
        ),
        span: pair.segments.reduce((sum, segment) => sum + segment.length, 0),
        foothold: new Vector3(),
        normal: new Vector3(0, 1, 0),
        swingEnd: new Vector3(),
        turn: createStepTurn(),
        swung: 0,
        swingCycles: definition.gait.swingFraction,
        isTimed: false,
        isLate: false,
        hasGround: false,
        isOnGround: false,
        isRaised: false,
        plantedNormal: new Vector3(0, 1, 0),
        settleSteps: SETTLE_STEPS,
        chain: { mount: new Vector3(x * side, y, z), side, heading: pair.heading, segments: pair.segments },
        // only a wave of many overlapping legs brings its own beat
        phase: (definition.gait.isOverlapping ? pair.phase?.[i] : undefined) ?? legPhase(pairIndex, i === 1, definition.legs.length),
        angles: [],
        liftoff: new Vector3(),
        held: new Vector3(),
        cutAt: 0,
        state: {
          bodyNode: pair.bodyNode,
          isFront: isFrontPair(pairIndex, definition.legs.length),
          points: Array.from({ length: pair.segments.length + 1 }, () => new Vector3()),
          segmentCount: pair.segments.length,
          foot: new Vector3(),
          isSwinging: false,
        },
      };
    }),
  );
}

const inverse = new Quaternion();

/** Remembers where the standing foot is against its frame, for the lift-off to start from. */
export function holdFoot(chain: BodyChain, leg: Leg): void {
  const node = chain.nodes[leg.frame]!;
  leg.held.subVectors(leg.state.foot, node.position).applyQuaternion(inverse.copy(node.orientation).invert());
}

/** Something changed: every leg may settle again. */
export function unrest(ctx: { legs: readonly Leg[]; stillTime: number }): void {
  for (const leg of ctx.legs) leg.settleSteps = SETTLE_STEPS;
  ctx.stillTime = 0;
}
