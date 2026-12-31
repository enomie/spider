import { MathUtils } from 'three';
/** How the body has moved over a frame: speed, turning, whether it stands, and the tail that counters them. */
import type { AnimalMotion } from '../../shared/skeleton/animal-motion';
import { dampShare, signedAngle, RADIANS } from '../math';
import type { BodyFrame } from './body-frame';

export function createBodyMotion(animal: AnimalMotion, { center, forward, up }: BodyFrame, paws: readonly { isSwinging: boolean; isFront: boolean }[], isRearedUp: () => boolean) {
  const motion = {
    /** 0 standing, 1 walking, eased */
    stir: 0,
    /** degrees per second, eased */
    turning: 0,
    isStanding: true,
    speed: 0,
    /** the tail as counterweight, eased: degrees per segment */
    tail: { swing: 0, lift: 0 },
  };
  const lastCenter = center.clone();
  const lastForward = forward.clone();

  const measure = (dt: number): void => {
    const share = dampShare(animal.back.ease, dt);
    const before = motion.speed;
    motion.speed += (center.distanceTo(lastCenter) / dt - motion.speed) * Math.min(1, share * 3);
    const turned = signedAngle(lastForward, forward, up);
    motion.turning += (turned / RADIANS / dt - motion.turning) * share;
    lastCenter.copy(center);
    lastForward.copy(forward);
    // a forepaw held in the air, reared up, is not stepping
    motion.isStanding = motion.speed < 0.05 && !paws.some((paw) => paw.isSwinging && !(paw.isFront && isRearedUp()));
    motion.stir += ((motion.isStanding ? 0 : 1) - motion.stir) * share;
    const { most, ease, swing, brake } = animal.back.counter;
    const eased = dampShare(ease, dt);
    const pull = motion.turning * RADIANS * Math.max(0, motion.speed - animal.walk.speed);
    motion.tail = {
      swing: motion.tail.swing + (MathUtils.clamp(pull * swing, -most, most) - motion.tail.swing) * eased,
      lift: motion.tail.lift + (MathUtils.clamp(((before - motion.speed) / dt) * brake, -most, most) - motion.tail.lift) * eased,
    };
  };

  /** the floating origin moved by (x, z) */
  const shift = (x: number, z: number): void => {
    lastCenter.x -= x;
    lastCenter.z -= z;
  };

  return Object.assign(motion, { measure, shift });
}
