/** How the humanoid walks. Meters, seconds and degrees. All estimates, to be tuned by eye. */
import type { GaitDefinition } from '../creature-definition';
import type { FootworkSettings } from './animal-motion';

/** at its fastest; speeds between walking and this blend the two */
const RUN: GaitDefinition = { swingFraction: 0.68, maxStride: 0.8, stepHeight: 0.24, sprintStride: 0.8, sprintStepHeight: 0.24, minCadence: 1.35 };

const WALK: GaitDefinition = { swingFraction: 0.4, maxStride: 0.75, stepHeight: 0.11, sprintStride: 0.75, sprintStepHeight: 0.11, minCadence: 0.9 };

export const HUMANOID_MOTION = {
  walk: {
    gait: WALK,
    /** meters per second, and per second squared */
    speed: 1.3,
    acceleration: 2.5,
  },
  run: {
    gait: RUN,
    /** speeds over which walking turns into running, meters per second */
    from: [1.7, 2.8] as const,
    /** speed a run gets to by Shift, unless set otherwise, and per second squared up and down */
    speed: 6,
    acceleration: 4,
    brake: 7,
    /** step height of a slow run, as a share of the fastest one */
    jog: 0.55,
    /** how far ahead a foot is set down, as a share of what centers the stance under the hips */
    reach: 0.55,
    /** the pelvis: lower on bent knees, and up and down with each step, meters */
    squat: 0.05,
    bounce: 0.035,
    /** degrees the trunk leans forward, running and sprinting */
    lean: [8, 16],
    /** arms as for the walk below */
    arms: { swing: 45, elbow: 80, lift: 20 },
    push: 55,
  },
  jump: {
    /** seconds to full power */
    chargeTime: 0.6,
    /** seconds the legs take to stretch after the push off */
    stretchTime: 0.14,
    /** a foot this close to the ground has arrived as the hips land, meters; the others follow in these seconds */
    touchReach: 0.06,
    followTime: 0.18,
    /** seconds of the step that gathers both feet under the hips before a leap */
    gatherTime: 0.18,
    /** fastest take-off, standing and with Shift, meters per second, and the room the path keeps */
    /** a leap with no aim: two legs push more up than ahead; see leapVelocity in core/jump.ts */
    leap: { rise: 0.65, reach: 0.4, fadesWithSpeed: true },
    speed: 5.2,
    sprintSpeed: 6.2,
    clearance: 0.35,
    /** gathered: the pelvis goes down, meters, and the trunk forward and the arms back, degrees */
    crouch: { depth: 0.3, lean: 35, arms: 50 },
    /** the arms raised in the air, degrees */
    arms: 60,
    /** most the legs give way on landing, meters, and the longest until they have, seconds */
    depth: 0.28,
    absorbTime: 0.16,
    /** speed of an impact after a fall that makes it go limp */
    limpSpeed: 9,
  },
  /** standing: seconds, degrees, meters and rates per second */
  idle: {
    breath: { period: 4.2, chest: 1.6, arms: 1 },
    /** onto one foot: after `first` seconds, then every so often */
    weight: { first: 2.5, every: [4, 9] as const, sway: 0.05, roll: 3.5, rate: 1.6 },
    /** looking around: the eyes go first, as far as `eyes` ahead of the head */
    look: { first: 1.5, every: [2, 5] as const, turn: 55, nod: 10, eyes: 22, eyeRate: 12, headRate: 2.5 },
  },
  /** how a hand hangs that holds nothing: degrees its joints are bent, from the knuckle to the tip */
  relaxedHand: {
    /** from the index to the little finger */
    fingers: [[7, 11, 7], [10, 16, 9], [14, 22, 12], [18, 27, 15]],
    thumb: [8, 10, 12],
    /** so much more closed in a full run */
    running: 1.6,
  },
  mantle: {
    /** ledges it gets onto, meters over its feet, and how far ahead of its hips they may be */
    lowest: 0.5,
    highest: 2.2,
    reach: 0.9,
    /** free room needed over the ledge, and the thickest wall it goes over */
    headroom: 1,
    thin: 0.45,
    /** how far below the edge its hips hang as its hands reach it, and half the width of its grip */
    hang: 1.05,
    grip: 0.22,
    /** degrees the fingers and thumbs close on the edge */
    fingers: { tips: 35, thumb: 18 },
  },
  climb: {
    /** how far ahead of its hips a face may be, and how far off it the hips keep */
    reach: 0.9,
    distance: 0.3,
    /** meters per second up, down and along, and seconds until it has hold */
    speed: 0.95,
    reachTime: 0.35,
    /** holds of hands and feet: half the width, and above the hips */
    hands: [0.27, 0.8] as const,
    feet: [0.2, -0.72] as const,
    /** seconds a hand or foot takes to the next hold, set this far ahead; the body waits for one left this far behind */
    swingTime: 0.09,
    lead: 0.18,
    behind: 0.2,
    /** degrees the trunk leans, and how far the knees turn out */
    lean: 4,
    splay: 0.7,
  },
  /** ducked: how far the pelvis goes down and back, meters, and the trunk forward, degrees */
  duck: {
    depth: 0.36,
    back: 0.08,
    lean: 34,
    /** arms forward and elbows bent further, degrees */
    arms: 20,
    elbow: 25,
    /** share of the walking speed and of the longest stride */
    speed: 0.6,
    stride: 0.7,
    /** how fast it goes down and up, per second */
    rate: 2.5,
    /** heights over the ground under which it walks ducked and upright, meters */
    head: 1.25,
    upright: 1.75,
  },
  turnRate: 130,
  /** facing the view: how fast it turns after it, degrees per second */
  viewTurnRate: 360,
  /** and the share of speed and longest stride that is left going sideways and backward */
  aside: { speed: 0.5, stride: 0.4 },
  /** sideways it takes quick steps, cycles per second at least, or the legs would straddle */
  asideCadence: 1.8,
  back: { speed: 0.65, stride: 0.75 },
  /** steps per second at least while it turns as fast as it can */
  turnCadence: 1.5,
  /** degrees of the steepest slope it walks */
  steepest: 40,
  /**
   * going up a slope it bends over, the more the steeper: by `lean` degrees at ground of `onFours` degrees, from where it
   * goes on all fours if the slope gets too steep to walk
   */
  stoop: { onFours: 32, lean: 55 },
  /** share of the slope the trunk leans by, going up and going down */
  lean: { up: 0.45, down: 0.2 },
  /** higher than this it does not step: it stops before it */
  stepOver: 0.3,
  /** degrees a thigh turns against the pelvis: back and forward, in and out */
  hip: { flex: [-30, 120] as const, out: [-30, 55] as const },
  /** degrees the elbows are bent standing; how the walk moves trunk and arms is its gait style (`gait-style.ts`) */
  arms: { elbow: 12 },
  /** degrees the foot rocks onto its ball as it pushes off, and onto its heel as it strikes */
  roll: { push: 42, strike: 16 },
  footwork: {
    climbClearance: 0,
    embrace: { ahead: 0, width: 0 },
    turnSpread: { front: 0, rear: 0.05, still: 1, fullSpeed: 1 },
    toeReach: 0.075,
    climb: { time: 0.3, boundTime: 0.3 },
  } satisfies FootworkSettings,
};
