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
  /** the rear sight, and how far ahead of the aiming eye it is held; the sight line runs along z */
  sight: { rear: Triple; eyeDistance: number };
  muzzle: Triple;
}
