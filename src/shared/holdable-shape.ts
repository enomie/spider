/**
 * The boxes a held weapon stands in for: what is drawn, and what must not enter a body. Weapon space as
 * `holdable.ts` has it.
 */
import type { Holdable, Triple } from './holdable';

/** what a box is for: the weapon itself along the barrel, what is looked through, what it is held by */
export type HoldablePart = 'barrel' | 'sight' | 'grip';

export interface HoldableBox extends Box {
  part: HoldablePart;
}

/** a box of anything drawn or lying about */
export interface Box {
  /** width, height, length */
  size: Triple;
  at: Triple;
  /** radians it leans about the side axis */
  rake?: number;
}

/** meters: width of slide and grip, height of the slide, size of the grip and of a sight */
const WIDTH = 0.03;
const SLIDE = 0.035;
const GRIP = { height: 0.1, length: 0.045, rake: 0.25 };
const POST = 0.008;
/** the notch of the rear sight and the front post seen in it */
const NOTCH = 0.007;
const BEAD = 0.0035;
/** of the long weapons: their body, the stock under its end, and how far apart their sights stand */
const BODIES = { shoulderPocket: { width: 0.055, height: 0.075 }, shoulderTop: { width: 0.11, height: 0.11 } };
const STOCK = { height: 0.13, length: 0.13 };
const SIGHT_BASE = 0.3;
export function holdableShapes({ sight, muzzle, anchor }: Holdable): HoldableBox[] {
  const boxes: HoldableBox[] = [];
  const box = (part: HoldablePart, width: number, height: number, length: number, y: number, z: number, x = 0, rake?: number): void => {
    boxes.push({ part, size: [width, height, length], at: [x, y, z], rake });
  };
  // the pistol begins at its rear sight, a long weapon where it rests on the body
  const back = anchor ? anchor.at[2] : sight.rear[2];
  const length = muzzle[2] - back;
  const body = anchor ? BODIES[anchor.on] : { width: WIDTH, height: SLIDE };
  // behind the receiver only the lower stock goes on to the shoulder: the cheek comes down over it
  const stock = anchor?.on === 'shoulderPocket' ? STOCK.length : 0;
  box('barrel', body.width, body.height, length - stock, muzzle[1], back + stock + (length - stock) / 2);
  box('grip', WIDTH, GRIP.height, GRIP.length, muzzle[1] - GRIP.height / 2, anchor ? -GRIP.length / 2 : back + GRIP.length / 2, 0, GRIP.rake);
  if (anchor?.on === 'shoulderPocket') box('grip', WIDTH, STOCK.height, STOCK.length, muzzle[1] - STOCK.height / 2, back + STOCK.length / 2);
  // the tops of the sights lie on the sight line, above the body; beside it, a bracket holds them
  const top = muzzle[1] + body.height / 2;
  const tall = sight.rear[1] - top;
  const front = anchor ? sight.rear[2] + SIGHT_BASE : muzzle[2] - POST;
  const [side] = sight.rear;
  for (const way of [-1, 1]) box('sight', POST, tall, POST, top + tall / 2, sight.rear[2], side + (way * (NOTCH + POST)) / 2);
  box('sight', BEAD, tall, POST, top + tall / 2, front, side);
  if (Math.abs(side) > body.width / 2) box('sight', side + POST, POST, front - sight.rear[2] + POST, top - POST / 2, (sight.rear[2] + front) / 2, side / 2);
  return boxes;
}
