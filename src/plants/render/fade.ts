import type { Node } from 'three/webgpu';
import { dot, fract, screenCoordinate, select, vec2 } from 'three/tsl';

/**
 * Which pixels to draw while one look dissolves into another. `fade` from above zero to one lets a look appear; the
 * same value negated lets the other one leave through exactly the remaining pixels.
 */
export function ditherMask(fade: Node<'float'>): Node<'bool'> {
  const noise = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
  return select(fade.greaterThanEqual(0), noise.lessThan(fade), noise.greaterThanEqual(fade.negate()));
}
