/**
 * One that walks upright and climbs on all fours, as every backboned animal does: where the ground ahead turns into a
 * slope too steep to walk, it goes down on all fours and climbs on, and it stands up again on level ground. A built wall,
 * which rises from the floor at once, stays for it to pull itself up.
 */
import { Vector3 } from 'three';
import type { Surface } from '../surface';
import type { MoveInput } from '../move-input';
import { HUMANOID_MOTION } from '../../shared/skeleton/humanoid-motion';
import { RADIANS, WORLD_UP } from '../math';
import type { Walker } from './walker';
import type { SegmentPose } from './skeleton';

/** how far ahead it looks for a slope, the spacing of the looks and how far above the ground they start, meters */
const LOOK = 1.6;
const SAMPLE = 0.15;
const ABOVE = 0.6;
/** under this slope it is level enough to stand up on, cosine */
const LEVEL = Math.cos(15 * RADIANS);

export interface UprightOrFoursOptions {
  surface: Surface;
  /** how steeply the trunk of a pose rises from the hips to the shoulders, radians */
  trunkOf(pose: readonly SegmentPose[]): number;
  upright(position: Vector3, heading: number): Walker;
  fours(position: Vector3, heading: number): Walker;
  position: Vector3;
  heading: number;
}

export function createUprightOrFours({ surface, trunkOf, upright, fours, position, heading }: UprightOrFoursOptions): Walker {
  let isOnFours = false;
  let isUprightAllowed = true;
  let active = upright(position, heading);
  /** what it was told, for the one it goes on as */
  const settings = { runSpeed: undefined as number | undefined, backMotion: undefined as number | undefined };
  const from = new Vector3();
  const to = new Vector3();
  const hit = new Vector3();
  const normal = new Vector3();
  const forward = new Vector3();
  const ground = new Vector3();

  /** the ground at `ahead` meters from `at`, no more than a step over `level`; its normal into `normal` */
  const look = (at: Vector3, ahead: number, level: number): number | null => {
    from.copy(at).addScaledVector(forward, ahead).setY(level + ABOVE);
    return surface.cast(from, to.copy(from).setY(level - ABOVE), hit, normal) ? hit.y : null;
  };

  /** whether a slope too steep to walk rises ahead of `at` out of ground it can walk on, not as a wall does */
  const isSlopeAhead = (at: Vector3): boolean => {
    let level = at.y;
    let steep = 0;
    for (let ahead = SAMPLE; ahead <= LOOK; ahead += SAMPLE) {
      const found = look(at, ahead, level);
      if (found === null || found - level > HUMANOID_MOTION.stepOver) return false;
      steep = normal.y < Math.cos(HUMANOID_MOTION.steepest * RADIANS) && found > level + 0.02 ? steep + 1 : 0;
      if (steep > 1) return true;
      level = found;
    }
    return false;
  };

  /** level under it and nothing but level ground just ahead */
  const isLevelAt = (at: Vector3): boolean =>
    [-0.4, 0, 0.4, 0.8].every((ahead) => look(at, ahead, at.y) !== null && normal.y > LEVEL && Math.abs(hit.y - at.y) < 0.2);

  const goOnAs = (next: typeof upright, at: Vector3, trunk?: number): void => {
    const stood = active.pose();
    active = next(at, active.heading);
    if (settings.runSpeed !== undefined) active.setRunSpeed(settings.runSpeed);
    if (settings.backMotion !== undefined) active.setBackMotion(settings.backMotion);
    if (trunk !== undefined) active.startUpright?.(trunk);
    active.takeOver(stood);
  };

  /** goes on as one on all fours, from the height it stands at down by its own legs */
  const goDown = (): void => {
    goOnAs(fours, ground.copy(active.position), trunkOf(active.pose()));
    active.setUpright!(false);
  };

  const change = (input: MoveInput): void => {
    if (active.isAirborne) return;
    // told to stay on all fours it goes down wherever it is, moving or not
    if (!isUprightAllowed) {
      if (isOnFours) return;
      isOnFours = true;
      goDown();
      return;
    }
    const isStill = Math.hypot(input.x, input.z) === 0;
    forward.set(Math.sin(active.heading), 0, Math.cos(active.heading));
    if (!isOnFours) {
      if (isStill) return;
      // bent right over first, so it goes down from there
      const bent = (active.steepness ?? 0) >= HUMANOID_MOTION.stoop.onFours * RADIANS * 0.95;
      if (!bent || !isSlopeAhead(active.position)) return;
      isOnFours = true;
      goDown();
      return;
    }
    // on all fours its place is its trunk: the ground is under that
    const height = surface.groundBelow(active.center, 0, 1.2);
    if (height === null) return;
    ground.copy(active.center).setY(height);
    if (!isLevelAt(ground)) return;
    // it first rears up by its own legs, standing or on the way
    active.setUpright!(true);
    if (active.upright! < 1) return;
    isOnFours = false;
    goOnAs(upright, ground);
  };

  return {
    get position() {
      return active.position;
    },
    get center() {
      return active.center;
    },
    get heading() {
      return active.heading;
    },
    get isAirborne() {
      return active.isAirborne;
    },
    get steepness() {
      return active.steepness;
    },
    get feet() {
      return active.feet;
    },
    get paws() {
      return active.paws;
    },
    get footsteps() {
      return active.footsteps;
    },
    pose: (posed) => active.pose(posed),
    update(dt, input) {
      if (dt > 0) change(input);
      active.update(dt, input);
    },
    look: (point) => active.look(point),
    toggleDuck: () => active.toggleDuck?.(),
    setUpright(isAllowed) {
      isUprightAllowed = isAllowed;
    },
    charge: () => active.charge(),
    cancelCharge: () => active.cancelCharge(),
    release: (point, way) => active.release(point, way),
    letGo: () => active.letGo(),
    canJump: (point, way) => active.canJump(point, way ?? WORLD_UP),
    takeImpact: () => active.takeImpact(),
    takeOver: (stood) => active.takeOver(stood),
    shift(x, z) {
      active.shift(x, z);
    },
    setGaitStyle: (style) => active.setGaitStyle?.(style),
    setBackMotion(amount) {
      settings.backMotion = amount;
      active.setBackMotion(amount);
    },
    setRunSpeed(value) {
      settings.runSpeed = value;
      active.setRunSpeed(value);
    },
  };
}
