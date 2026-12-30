/** What changes as it moves, shared by walking, what it does off its feet and posing. */
import { Vector3 } from 'three';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import { NEUTRAL_GAIT_STYLE, type GaitStyle } from '../../shared/skeleton/gait-style';
import type { Girdle } from './body-path';
import type { Footstep } from '../footstep-plan';
import { SIDES } from './upright-shared';

export type UprightState = ReturnType<typeof createState>;

/** "girdle" is the hips, standing on the ground; "height" of them over it */
export function createState(girdle: Girdle, height: number, facingWay: number) {
  const motion = HUMANOID_MOTION;
  const position = new Vector3();
  const center = new Vector3();
  const read = () => {
    center.copy(girdle.point);
    position.copy(girdle.point).setY(girdle.point.y - height);
  };
  read();

  return {
    position,
    center,
    /** takes position and center from the hips */
    read,
    /** the way it faces or goes, level */
    forward: new Vector3(),
    heading: facingWay,
    speed: 0,
    /** the way it goes; its own `forward` unless it faces the view */
    way: new Vector3(0, 0, 1),
    cycle: 0,
    /** of the gait as it last walked: cycles per second, the share of one a foot swings, and how fast it turns */
    cadence: 0,
    swingFraction: 0,
    turning: 0,
    /** the footholds ahead */
    plan: [] as Footstep[],
    /** of the pelvis, over the ground */
    rise: girdle.point.y,
    /** strides counted by the feet, and how far the gait channels show, 0..1 */
    stride: 0,
    gaitShare: 0,
    /** told to duck, and how far down it is, 0..1 */
    isDucking: false,
    duck: 0,
    style: NEUTRAL_GAIT_STYLE as GaitStyle,
    /** per foot: the way it points, which it keeps while it stands, and how far it is rocked onto its ball */
    /** where the ball of each foot was last shown */
    shown: SIDES.map(() => null as Vector3 | null),
    /** the feet a take-off holds, and how far it is up; see take-off.ts */
    hold: null as 'hind' | 'all' | null,
    rear: 0,
    /** how far it bends over for the steepness, radians of ground, eased */
    steepness: 0,
    soles: SIDES.map(() => ({ heading: facingWay, roll: 0, normal: new Vector3(0, 1, 0) })),
    slope: 0,
    /** 0 walking .. 1 running, by the speed, and how far toward a sprint */
    running: 0,
    sprinting: 0,
    runSpeed: motion.run.speed as number,
    /** how much the upper body moves: 0 stiff, 1 as meant */
    bodyMotion: 1,
    /** of the pelvis in step with the run, meters */
    bounceHeight: 0,
    facing: 1,
    /** seconds since it was last posed */
    elapsed: 0,
  };
}
