/** How the humanoid walks. Meters, seconds and degrees. All estimates, to be tuned by eye. */
import type { GaitDefinition } from '../creature-definition';
import type { FootworkSettings } from './animal-motion';

/** at its fastest; speeds between walking and this blend the two */
const RUN: GaitDefinition = { swingFraction: 0.68, maxStride: 0.8, stepHeight: 0.24, sprintStride: 0.8, sprintStepHeight: 0.24, minCadence: 1.35 };

const WALK: GaitDefinition = { swingFraction: 0.4, maxStride: 0.75, stepHeight: 0.06, sprintStride: 0.75, sprintStepHeight: 0.06, minCadence: 0.9 };

export const HUMANOID_MOTION = {
  walk: {
    gait: WALK,
    /** share of the cycle at which the left and the right foot lift */
    phases: [0, 0.5],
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
    /** a planted foot this far behind its place can no longer push, meters */
    trail: 0.15,
    /** share of the full push one leg alone gives */
    lonePush: 0.85,
    /** coming down after one leg pushed, how far that leg has reached down when the other lands, share */
    trailingReach: 0.6,
    /** a foot this close to the ground has arrived as the hips land, meters; the others follow in these seconds */
    touchReach: 0.06,
    followTime: 0.18,
    /** fastest take-off, standing and with Shift, meters per second, and the room the path keeps */
    speed: 5.2,
    sprintSpeed: 6.2,
    clearance: 0.35,
    /** gathered: the pelvis goes down, meters, and the trunk forward and the arms back, degrees */
    crouch: { depth: 0.3, lean: 35, arms: 50 },
    /** in the air: how far below the hips the drawn up feet are, as a share of standing, and how fast they get there */
    drawn: 0.62,
    tuck: 14,
    /** how long before the end of a path, and how high above the ground in a fall, the feet reach down */
    reachTime: 0.25,
    reachHeight: 0.6,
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
  turnRate: 130,
  /** steps per second at least while it turns as fast as it can */
  turnCadence: 1.5,
  /** degrees of the steepest slope it walks */
  steepest: 40,
  /** share of the slope the trunk leans by, going up and going down */
  lean: { up: 0.45, down: 0.2 },
  /** higher than this it does not step: it stops before it */
  stepOver: 0.3,
  /** the pelvis moving over the standing foot, meters, and turning with the leading leg, degrees */
  hips: { sway: 0.025, twist: 5 },
  /** degrees the shoulders turn against the hips, the arms swing, and the elbows are bent, at rest and more swung ahead */
  arms: { counter: 4, swing: 28, elbow: 12, lift: 25 },
  /** degrees the foot rocks onto its ball as it pushes off, and onto its heel as it strikes */
  roll: { push: 42, strike: 16 },
  footwork: {
    climbClearance: 0,
    embrace: { ahead: 0, width: 0 },
    turnSpread: { front: 0, rear: 0.05, still: 1, fullSpeed: 1 },
    climb: { time: 0.3, boundTime: 0.3, slack: 0.1 },
  } satisfies FootworkSettings,
};
