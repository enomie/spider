/** How the animal is going: what walking and flying both read and change. */
import { Quaternion, Vector3 } from 'three';
import { NEUTRAL_GAIT_STYLE, type GaitStyle } from '../../shared/skeleton/gait-style';

export function createGaitState(runSpeed: number) {
  return {
    /** told to duck, and how far down it is, 0..1 */
    isDucking: false,
    /** facing the view and going another way than ahead, that way (world, level); and turning on the spot to the view */
    isSliding: false,
    travel: new Vector3(0, 0, 1),
    isPivoting: false,
    /** share of its standing height it is carried at, less before and on a face */
    carry: 1,
    duck: 0,
    /** how far it is reared up on its hind legs, 0..1 */
    upright: 0,
    /** on two legs: 0 walking to 1 running; time in the present flight and how high it has it, meters */
    running: 0,
    flown: 0,
    hop: 0,
    /** how far its hips are down from standing tall, for its legs to reach the ends of its stride, meters */
    sink: 0,
    /** on two legs: the way over a planted foot, meters */
    reachOver: 0,
    /** off the ground: the side of the leg that goes ahead (1 left, -1 right, 0 both alike), and how far through its flight: 0 off the ground, 1 landing */
    leap: null as { lead: number; phase: number } | null,
    /** what its walk has of its own, where its stride is (0 the left hind foot down), and how much it walks, 0..1 */
    style: NEUTRAL_GAIT_STYLE as GaitStyle,
    stride: 0,
    striding: 0,
    /** body space of a held direction: turns with every surface taken */
    control: new Quaternion(),
    carried: new Quaternion(),
    movingSpeed: 0,
    runSpeed,
    isSprinting: false,
    cycle: 0,
    /** before a leap: the paws that stay where they stand, and how far its forequarters are up, 0..1 */
    hold: null as 'hind' | 'all' | null,
    rear: 0,
    /** 0 walk, 1 trot, 2 gallop, and between; changes no faster than the paws can follow */
    blend: 0,
    curving: 0,
    unsupported: 0,
  };
}

export type GaitState = ReturnType<typeof createGaitState>;

/** a value of the gaits, blended */
export function mixGaits(blend: number, of: (index: number) => number): number {
  const low = Math.min(1, Math.floor(blend));
  return of(low) + (of(low + 1) - of(low)) * (blend - low);
}
