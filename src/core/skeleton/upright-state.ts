/** What changes as it moves, shared by walking, what it does off its feet and posing. */
import { Vector3 } from 'three';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import type { Girdle } from './body-path';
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
    cycle: 0,
    /** of the pelvis: over the ground, to the side, and how far one leg leads, -1..1, positive the left */
    rise: girdle.point.y,
    sway: 0,
    lead: 0,
    /** per foot: the way it points, which it keeps while it stands, and how far it is rocked onto its ball */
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
