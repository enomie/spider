/**
 * What trunk, neck, head and tail do at this moment, as joint angles and the way the hips are turned: the gaits, the
 * movement of the back, ducking, gathering for a leap and standing idle.
 */
import { MathUtils, Quaternion } from 'three';
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import { groupOf } from '../../shared/skeleton/skeleton-definition';
import { RADIANS, WORLD_UP } from '../math';
import { computeBackMotion, computeCurve, computeRunMotion, computeTail } from './back';
import type { BodyFrame } from './body-frame';
import type { createBodyMotion } from './body-motion';
import type { GaitState } from './gait-state';
import { armsFreed } from './reared';
import { addAngles } from './grasp';
import { computeIdleTail, type createIdle } from './idle';
import { FORWARD, LATERAL } from './locomotion-axes';
import { styleSway, styleWave } from './style-pose';
import type { JointAngles, Segment } from '../../shared/skeleton/segment-types';

/** share of the back's rounding the hips take up, so the shoulders do not sink with it */
const HIP_SHARE = 0.9;

interface TrunkAnglesOptions {
  animal: AnimalMotion;
  segments: readonly Segment[];
  body: BodyFrame;
  state: GaitState;
  movement: ReturnType<typeof createBodyMotion>;
  /** nose down of shoulders and hips against the line between them, radians */
  pitched: Readonly<{ front: number; rear: number }>;
  /** how far it is gathered, 0..1 */
  coil: () => number;
  idle: ReturnType<typeof createIdle>;
  /** nose down of its hips at rest, radians */
  pitch: number;
}

export function createTrunkAngles({ animal, segments, body, state, movement, pitched, coil, idle, pitch }: TrunkAnglesOptions) {
  const { frame } = body;
  const orientation = new Quaternion().setFromAxisAngle(LATERAL, pitch);
  const isLeg = new Set(segments.filter((s) => s.definition.part === 'leg').map((s) => s.definition.name));
  const neck = segments.filter((s) => s.definition.part === 'neck').map((s) => s.definition);
  const tailCount = segments.filter((s) => s.definition.part === 'tail').length;

  /** `posed` are angles set from outside, `backMotion` how much the back moves, `age` seconds since it was put down */
  return (posed: JointAngles, backMotion: number, age: number) => {
    // what is set for a chain holds for each of its segments
    const chosen = Object.fromEntries(
      segments.flatMap(({ definition: { name } }) => {
        const own = posed[name] ?? posed[groupOf(name)];
        return own && !isLeg.has(name) ? [[name, own]] : [];
      }),
    );
    // the wave along the back and its curve in a turn are those of four legs: reared up they are gone, the weight goes
    // from foot to foot instead
    const fourLegged = 1 - armsFreed(state.upright);
    const walkShare = Math.max(0, 1 - state.blend) * fourLegged;
    const motion = computeBackMotion(animal, tailCount, state.cycle, (walkShare * movement.stir * backMotion) / (1 + Math.abs(movement.turning) / animal.back.turnCalm));
    const curve = computeCurve(animal.back, tailCount, movement.turning * backMotion);
    const run = computeRunMotion(animal, state.cycle, state.blend);
    const limit = animal.mover.spineBend * RADIANS;
    const hipPitch = MathUtils.clamp(pitched.rear, -limit, limit);
    const bend = MathUtils.clamp(pitched.front - hipPitch, -2 * limit, 2 * limit) / RADIANS / 2;
    // rounded while it gathers itself
    const gathered = coil() * animal.jump.crouchBend;
    const swayed = frame.clone()
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, hipPitch))
      .multiply(orientation)
      .multiply(new Quaternion().setFromAxisAngle(WORLD_UP, (motion.yaw + curve.yaw * fourLegged) * -RADIANS - styleWave(state, 'pelvisTurn')))
      .multiply(new Quaternion().setFromAxisAngle(FORWARD, motion.roll * RADIANS + styleSway(state, 'pelvisRoll')))
      .multiply(new Quaternion().setFromAxisAngle(LATERAL, (run.pitch * backMotion - gathered * HIP_SHARE) * RADIANS));
    const moved: Record<string, NonNullable<JointAngles[string]>> = {};
    for (const [name, own] of Object.entries(chosen)) moved[name] = { ...own };
    for (const [name, own] of Object.entries(motion.angles)) moved[name] = addAngles(moved[name], own);
    for (const [name, own] of Object.entries(computeTail(tailCount, movement.tail.swing, movement.tail.lift + coil() * animal.jump.tailLift + state.upright * animal.rearsTo))) moved[name] = addAngles(moved[name], own);
    for (const [name, own] of Object.entries(run.angles)) moved[name] = addAngles(moved[name], { bend: own.bend * backMotion });
    for (const [name, own] of Object.entries(computeIdleTail(animal.back, tailCount, age, 1 - movement.stir))) moved[name] = addAngles(moved[name], own);
    // the tail is the end of the spine: it carries the curve of the back on
    const flex = (run.angles.lowerBack.bend * backMotion + gathered) * animal.back.tail.follow;
    for (let i = 1; i <= animal.back.tail.followSegments; i++) moved[`tail${i}`] = addAngles(moved[`tail${i}`], { bend: flex });
    for (const [name, own] of Object.entries(curve.angles)) {
      // the neck shares its bend among its segments
      const names = name === 'neck' ? neck.map((s) => s.name) : [name];
      // head and tail still lead and follow, the trunk between them bends only on all fours
      const share = name === 'lowerBack' || name === 'chest' ? fourLegged : 1;
      for (const each of names) moved[each] = addAngles(moved[each], { side: (own.side * share) / names.length });
    }
    // ducking the neck goes down, and the head stays level enough to look ahead
    for (const { name } of neck) moved[name] = addAngles(moved[name], { bend: (animal.duck.neck * state.duck) / neck.length });
    moved.skull = addAngles(moved.skull, { bend: (-animal.duck.neck * state.duck) / 2 });
    // the back bends from the hips to the shoulders
    for (const name of ['lowerBack', 'chest']) moved[name] = addAngles(moved[name], { bend });
    for (const [name, share] of [['lowerBack', 1], ['chest', 0.5]] as const) {
      moved[name] = addAngles(moved[name], { bend: gathered * share });
    }
    // standing it breathes and looks around: the neck lies level, so the head turns about its side
    // axis, which turns it to the right
    const still = idle.read(backMotion).angles;
    for (const name of ['chest', 'eyeLeft', 'eyeRight']) moved[name] = addAngles(moved[name], still[name]!);
    const look = still.skull!;
    for (const { name } of neck) moved[name] = addAngles(moved[name], { side: (still.neck1!.twist! * -2) / neck.length, bend: (still.neck1!.bend! * 2) / neck.length });
    moved.skull = addAngles(moved.skull, { side: -look.twist!, bend: look.bend! });
    // reared up the neck stands steep: what turned about its side axis now turns about its length
    for (const name of [...neck.map((each) => each.name), 'skull']) {
      const turned = moved[name]!.side ?? 0;
      moved[name] = addAngles(moved[name], { side: -turned * state.upright, twist: -turned * state.upright });
    }
    // the chest turns and rolls of its own: about its length is turning reared up and rolling on all fours
    const [turn, roll] = [styleWave(state, 'chestTurn') / RADIANS, styleSway(state, 'chestRoll') / RADIANS];
    const u = state.upright;
    moved.chest = addAngles(moved.chest, { twist: MathUtils.lerp(roll, turn, u), side: MathUtils.lerp(turn, roll, u) });
    return { moved, swayed, motion, run };
  };
}
