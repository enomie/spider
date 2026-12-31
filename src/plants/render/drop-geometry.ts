import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';

export interface DropShape {
  /** length from the attach point to the point, in radii of the bulb */
  ratio: number;
  /** how far the point bends toward +z, in radii */
  curve?: number;
  /** 1 keeps the side toward +z straight, 0 tapers evenly around the middle */
  flat?: number;
  /** how far blunt teeth stand out on the side toward +z, as a share of the width there */
  teeth?: number;
  /** width from side to side behind the bulb, as a share of the height */
  thin?: number;
}

/** as many as a segment has, so both meet without a step */
const RADIAL_SEGMENTS = 20;
const BULB_RINGS = 7;
const SHAFT_RINGS = 24;
const TOOTHED_SHAFT_RINGS = 40;
const TOOTH_COUNT = 4;

/** corners around and rings along the drop; small or numerous drops can do with fewer */
export interface DropDetail {
  radial: number;
  bulbRings: number;
  shaftRings: number;
}
/** share of the length over which a thin drop narrows */
const NARROWING = 1 / 3;

/** radius along the shaft: it leaves the bulb smoothly and runs in slightly hollow to a sharp point */
const radiusAt = (t: number): number => 0.7 * (1 - MathUtils.smoothstep(t, 0, 1)) + 0.3 * (1 - t * t);

/**
 * A closed drop along +y: a round bulb of radius one around the origin, which is the attach point, and a point at
 * y = 1. Scale it by the radius of the bulb in x and z and by its length in y; `ratio` keeps the bulb round then.
 */
export function createDropGeometry(
  { ratio, curve = 0, flat = 1, teeth = 0, thin = 1 }: DropShape,
  detail?: DropDetail,
): BufferGeometry {
  const radial = detail?.radial ?? RADIAL_SEGMENTS;
  const bulbRings = detail?.bulbRings ?? BULB_RINGS;
  const positions: number[] = [];
  const addRing = (y: number, radius: number, middle: number, width: number, t: number): void => {
    for (let i = 0; i < radial; i++) {
      // a quarter turn ahead, so one corner of each ring lies straight toward +z
      const angle = (i / radial) * Math.PI * 2 + Math.PI / 2;
      const up = Math.sin(angle);
      const tooth = up > 0 ? 1 + teeth * Math.max(0, Math.sin(t * TOOTH_COUNT * 2 * Math.PI)) : 1;
      positions.push(Math.cos(angle) * radius * width, y, middle + up * radius * tooth);
    }
  };

  positions.push(0, -1 / ratio, 0);
  for (let i = bulbRings - 1; i >= 0; i--) {
    const angle = (i / bulbRings) * (Math.PI / 2);
    addRing(-Math.sin(angle) / ratio, Math.cos(angle), 0, 1, 0);
  }
  const rings = detail?.shaftRings ?? (teeth ? TOOTHED_SHAFT_RINGS : SHAFT_RINGS);
  for (let i = 1; i < rings; i++) {
    const t = i / rings;
    const radius = radiusAt(t);
    addRing(t, radius, flat * (1 - radius) + curve * t * t, MathUtils.lerp(1, thin, MathUtils.smoothstep(t, 0, NARROWING)), t);
  }
  positions.push(0, 1, flat + curve);

  const ringCount = bulbRings + rings - 1;
  const last = positions.length / 3 - 1;
  const at = (ring: number, i: number): number => 1 + ring * radial + (i % radial);
  const indices: number[] = [];
  for (let i = 0; i < radial; i++) {
    indices.push(0, at(0, i), at(0, i + 1));
    for (let ring = 0; ring < ringCount - 1; ring++) {
      indices.push(at(ring, i), at(ring + 1, i), at(ring, i + 1));
      indices.push(at(ring, i + 1), at(ring + 1, i), at(ring + 1, i + 1));
    }
    indices.push(at(ringCount - 1, i), last, at(ringCount - 1, i + 1));
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
