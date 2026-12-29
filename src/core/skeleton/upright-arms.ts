/** The arms and hands of the upright walker: how they come to hold a ledge or a wall, and how the palms turn. */
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Surface } from '../surface';
import type { Girdle } from './body-path';
import { createGrasp } from './grasp';
import { createLimbSolver } from './living-limbs';
import { lay } from './limbs';
import type { SegmentPose, Segment } from './skeleton';
import type { UprightBones } from './upright-bones';
import type { createClimb } from './upright-climb';
import type { createMantle } from './upright-mantle';
import { SIDES } from './upright-shared';
import { WORLD_UP } from '../math';

/** fastest a gripping hand is shown to move, meters per second */
const HAND_SPEED = 4;

export interface ArmsOptions {
  surface: Surface;
  segments: readonly Segment[];
  bones: UprightBones;
  /** the hips */
  girdle: Girdle;
  mantle: ReturnType<typeof createMantle>;
  climb: ReturnType<typeof createClimb>;
}

export function createArms({ surface, segments, bones, girdle, mantle, climb }: ArmsOptions) {
  const { arms, lengthOf } = bones;
  /** how far the hands hold on, 0..1, and where they are shown, from the hips: eased from one way of holding to the next */
  let gripShare = 0;
  /** how far the hands hold a face upright rather than the top of a ledge, 0..1 */
  let wallShare = 0;
  const grips = SIDES.map(() => new Vector3());
  const solve = createLimbSolver(segments);
  const hands = createGrasp(segments, arms.map(({ meta, toes }, i) => ({ side: SIDES[i]!, isFront: true, meta, toes })), surface);

  /** the hands come onto what holds them and off it again without a jump */
  const easeGrip = (dt: number): void => {
    const holding = mantle.ledge ? mantle : climb.isClimbing ? climb : null;
    const wanted = holding?.state.hands ?? 0;
    const before = gripShare;
    gripShare += MathUtils.clamp(wanted - gripShare, -4 * dt, 4 * dt);
    wallShare += MathUtils.clamp((climb.isClimbing ? 1 : 0) - wallShare, -4 * dt, 4 * dt);
    if (!holding) return;
    const at = new Vector3();
    grips.forEach((shown, i) => {
      holding.handAt(i === 0 ? 1 : -1, at).sub(girdle.point);
      if (before === 0) shown.copy(at);
      else shown.add(at.sub(shown).clampLength(0, HAND_SPEED * dt));
    });
  };

  /** the arms reaching for the ledge, over their swing by how far the hands are on it */
  const hold = (poses: SegmentPose[], ahead: Vector3): void => {
    const share = gripShare;
    if (share <= 0) return;
    const side = new Vector3().crossVectors(WORLD_UP, ahead);
    // the hand lies ahead over a ledge, and points up a wall
    const along = ahead.clone().addScaledVector(WORLD_UP, -0.2).lerp(ahead.clone().multiplyScalar(0.3).add(WORLD_UP), wallShare).normalize();
    arms.forEach(({ blade, upper, lower, meta, toes }, i) => {
      const sign = i === 0 ? 1 : -1;
      const held = grips[i]!.clone().add(girdle.point);
      // the wrist a hand's length behind the grip on a ledge, below it on a wall
      const wrist = held.clone()
        .addScaledVector(ahead, MathUtils.lerp(-0.07, -0.05, wallShare))
        .addScaledVector(WORLD_UP, MathUtils.lerp(0.02, -0.06, wallShare));
      wrist.lerpVectors(poses[meta]!.start, wrist, share);
      // the shoulder goes up and forward after a hand that reaches high
      const { start: root, end: tip } = poses[blade]!;
      const raise = share * MathUtils.clamp((wrist.y - tip.y) / lengthOf(upper) + 0.5, 0, 1);
      const raised = tip.clone().sub(root).normalize().addScaledVector(WORLD_UP, 0.4 * raise).addScaledVector(ahead, 0.15 * raise)
        .setLength(lengthOf(blade)).add(root);
      const shoulder = poses[upper]!.start.clone().add(raised).sub(tip);
      poses[blade] = lay(poses[blade]!, root, raised);
      // elbows out and down
      const pole = side.clone().multiplyScalar(sign).addScaledVector(WORLD_UP, -0.6).addScaledVector(ahead, -0.4);
      const [elbow, reached] = solve(poses, upper, lower, shoulder, wrist, pole);
      const knuckle = reached.clone().addScaledVector(along, lengthOf(meta));
      knuckle.lerpVectors(poses[meta]!.end.clone().sub(poses[meta]!.start).add(reached), knuckle, share);
      poses[upper] = lay(poses[upper]!, shoulder, elbow);
      poses[lower] = lay(poses[lower]!, elbow, reached);
      poses[meta] = lay(poses[meta]!, reached, knuckle);
      const fingers = poses[toes]!.end.clone().sub(poses[toes]!.start).normalize().lerp(along, share).normalize();
      poses[toes] = lay(poses[toes]!, knuckle, knuckle.clone().addScaledVector(fingers, lengthOf(toes)));
    });
  };

  /** turns forearms and hands about themselves: palms to the thighs, or onto what they hold */
  const turnPalms = (poses: SegmentPose[], ahead: Vector3): void => {
    const side = new Vector3().crossVectors(WORLD_UP, ahead);
    const holding = WORLD_UP.clone().negate().lerp(ahead, wallShare).normalize();
    arms.forEach(({ lower, meta, toes }, i) => {
      const wanted = side.clone().multiplyScalar(i === 0 ? -1 : 1).lerp(holding, gripShare).normalize();
      for (const part of [lower, meta, toes]) {
        const { orientation } = poses[part]!;
        const axis = new Vector3(0, 1, 0).applyQuaternion(orientation);
        // both as they lie across the bone
        const palm = new Vector3(0, 0, 1).applyQuaternion(orientation);
        const goal = wanted.clone().addScaledVector(axis, -wanted.dot(axis));
        if (goal.lengthSq() < 1e-4) continue;
        const angle = Math.atan2(new Vector3().crossVectors(palm, goal).dot(axis), palm.dot(goal));
        poses[part] = { ...poses[part]!, orientation: new Quaternion().setFromAxisAngle(axis, angle).multiply(orientation) };
      }
    });
  };

  return {
    /** how far the hands hold on, 0..1 */
    get gripShare() {
      return gripShare;
    },
    /** of each arm, the hand */
    hands,
    easeGrip,
    hold,
    turnPalms,
  };
}
