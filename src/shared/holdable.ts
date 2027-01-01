/**
 * Everything held is described by data: the kit knows no weapon by name. Weapon space: z along the barrel, y up, x to the
 * left. See `docs/HANDS_AND_WEAPONS.md`.
 */
export type Triple = readonly [x: number, y: number, z: number];

export interface GripFrame {
  /** where the wrist lies */
  wrist: Triple;
  /** which way the fingers go from it, and which way the palm faces */
  fingers: Triple;
  palm: Triple;
  /** how far the digits close, degrees per bone; the index finger rests on the trigger */
  curl: { fingers: number; index: number; thumb: number };
}

export interface CarryStyle {
  /**
   * Along the aim, x left, y up, z ahead: where the rear sight is carried, seen from the aiming eye; of what has a body
   * anchor, how far that is from its place on the body.
   */
  at: Triple;
  /** the side of each elbow, in the space of the body */
  elbows: { main: Triple; support: Triple };
}

export type SlotName = 'thigh' | 'backLeft' | 'backRight';

export interface Holdable {
  grips: {
    /** the right hand */
    main: GripFrame;
    support?: GripFrame;
  };
  /**
   * The top of the rear sight, the front sight ahead of it at the same height: the sight line runs along z. `zoom` is
   * the share of the view left when looking through them.
   */
  sight: { rear: Triple; zoom: number };
  /** aimed, it lies on the line of sight; ready, it is held closer and a little lower, the arms loose */
  carry: { ready: CarryStyle; aimed: CarryStyle };
  muzzle: Triple;
  /** the place on the body that keeps it */
  slot: SlotName;
  /** its magazines on the belt: how many spares, and where round the hips, radians from the front to the left */
  spares: { count: number; at: number; size: Triple };
  /** kilograms */
  mass: number;
  fire: {
    /** seconds between rounds, and whether it goes on while the trigger is held */
    interval: number;
    isAutomatic: boolean;
    rounds: number;
    /** what a round gives it: meters per second back, radians per second up */
    kick: { back: number; up: number };
  };
  /** where the support hand takes the magazine */
  magazine: GripFrame;
  /** what rests on the body: in the shoulder pocket or on top of the shoulder; none is held out before the eye */
  anchor?: { on: 'shoulderPocket' | 'shoulderTop'; at: Triple };
  /** how far the trunk is turned off the target holding it, radians to the left */
  bladed?: number;
}
