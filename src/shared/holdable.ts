/**
 * Everything held is described by data: the kit knows no weapon by name. Weapon space: z along the barrel, y up, x to the
 * left. See `docs/HANDS_AND_WEAPONS.md`.
 */
type Triple = readonly [x: number, y: number, z: number];

export interface GripFrame {
  /** where the wrist lies */
  wrist: Triple;
  /** which way the fingers go from it, and which way the palm faces */
  fingers: Triple;
  palm: Triple;
  /** the side of the elbow, in the space of the body: x left, y up, z ahead */
  elbow: Triple;
  /** how far the digits close, degrees per bone; the index finger rests on the trigger */
  curl: { fingers: number; index: number; thumb: number };
}

export interface Holdable {
  grips: {
    /** the right hand */
    main: GripFrame;
    support?: GripFrame;
  };
  /** the rear sight; the sight line runs along z */
  sight: { rear: Triple };
  /**
   * Where the rear sight is carried, seen from the aiming eye along the aim: x left, y up, z ahead. Aimed it lies on the
   * line of sight; ready it is held closer and lower, the arms loose.
   */
  carry: { ready: Triple; aimed: Triple };
  muzzle: Triple;
}
