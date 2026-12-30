/**
 * The swinging leg of one that walks upright, moved by its joints: the angle of the leg at the hip and the bend of the
 * knee each run smoothly from how it left the ground to how it comes down on its foothold. The ankle follows from them,
 * so the knee can not snap however near to straight the leg is.
 */
import { MathUtils, Vector3 } from 'three';

/** the knee bent in mid swing, degrees, and more of it per meter the step goes up or down */
const BEND = 62;
const BEND_PER_METER = 90;
/** fastest the angles it makes for change as the foothold does, radians per second */
const RETARGET = 5;
/** the least bend it comes down with, degrees */
const LANDING_BEND = 6;
const RADIANS = Math.PI / 180;

interface Leg {
  /** of the thigh and the shank */
  upper: number;
  lower: number;
}

export interface Swing {
  /** 0..1 through the swing, and how long it takes in seconds */
  progress: number;
  duration: number;
  /** meters per second the hips go ahead */
  speed: number;
}

interface Angles {
  /** of the leg from straight down: ahead and aside */
  ahead: number;
  aside: number;
  /** of the knee, radians */
  knee: number;
}

/** angles of the leg whose ankle is at `way` from its hip, in the frame of the heading */
function anglesOf({ upper, lower }: Leg, way: Vector3): Angles {
  const reach = MathUtils.clamp(way.length(), Math.abs(upper - lower) + 1e-3, upper + lower - 1e-4);
  return {
    ahead: Math.atan2(way.z, -way.y),
    aside: Math.atan2(way.x, Math.hypot(way.y, way.z)),
    knee: Math.acos(MathUtils.clamp((reach ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower), -1, 1)),
  };
}

export function createLegSwing(leg: Leg) {
  let from: Angles | null = null;
  let stood: Angles | null = null;
  /** what it makes for, and how far through the swing it last was */
  let held: Angles | null = null;
  let last = 0;

  return {
    /** remembers how the leg stands: it leaves the ground from there */
    stand(way: Vector3): void {
      stood = anglesOf(leg, way);
      from = null;
      held = null;
    },
    /**
     * Where the ankle is from the hip, in the frame of the heading; `landing` is where it is to be from the hip as it
     * comes down, and `rise` how much higher that step ends than it began.
     */
    swing(swing: Swing, landing: Vector3, rise: number, target: Vector3): Vector3 {
      const wanted = anglesOf(leg, landing);
      wanted.knee = Math.max(wanted.knee, LANDING_BEND * RADIANS);
      if (!held) [held, last] = [wanted, 0];
      const most = RETARGET * Math.max(0, swing.progress - last) * swing.duration;
      for (const key of ['ahead', 'aside', 'knee'] as const) held[key] += MathUtils.clamp(wanted[key] - held[key], -most, most);
      last = swing.progress;
      const to = held;
      from ??= stood ?? to;
      const { progress: t, duration, speed } = swing;
      const smooth = t * t * t * (10 - 15 * t + 6 * t * t);
      // at both ends the foot rests on the ground, so the leg turns back as fast as the hips go on
      const turn = (-speed / (leg.upper + leg.lower)) * duration;
      const ends = t * (1 - t) ** 3 * (1 + 3 * t) - t ** 3 * (1 - t) * (4 - 3 * t);
      const ahead = MathUtils.lerp(from.ahead, to.ahead, smooth) + turn * ends;
      const aside = MathUtils.lerp(from.aside, to.aside, smooth);
      const bent = (BEND + BEND_PER_METER * Math.abs(rise)) * RADIANS;
      const bump = Math.max(0, bent - (from.knee + to.knee) / 2);
      const knee = MathUtils.lerp(from.knee, to.knee, smooth) + bump * Math.sin(Math.PI * t) ** 2;
      const reach = Math.sqrt(leg.upper ** 2 + leg.lower ** 2 + 2 * leg.upper * leg.lower * Math.cos(knee));
      return target.set(Math.sin(aside), -Math.cos(aside) * Math.cos(ahead), Math.cos(aside) * Math.sin(ahead)).multiplyScalar(reach);
    },
  };
}
