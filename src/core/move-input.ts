/**
 * Wanted movement as if on the floor, in world x/z; length 0..1 sets the share of top speed. On walls and ceilings it
 * is carried along with the surface, so a held direction keeps going the same way.
 */
export interface MoveInput {
  x: number;
  z: number;
  /** wanted climb while flying, -1..1; ignored on a surface */
  y?: number;
  /** where the view looks: a flyer that holds its heading faces there */
  facing?: { x: number; z: number };
  /** faster running and stronger jumps */
  isSprinting?: boolean;
}
