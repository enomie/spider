import { Group, Vector3 } from 'three';
import { createTuftField, type Tuft } from '../plants/render/tufts';
import { meadowAround } from './meadow-layout';
import { BLOCKS } from './obstacle-course';
import { soilSpotsAround } from './soil-map';
import { CELL } from './suspension/shared/config';
import { ORIGIN } from './suspension/shared/origin';
import { terrain } from './suspension/shared/terrain';

/** tufts dissolve between these distances to the creature, meters */
const FADE = { from: 16, to: 24 };
/** the meadow is laid anew once the creature is this far from its center, meters */
const MAX_OFFSET = 3;
/** tufts put on the ground per frame while the meadow is laid anew */
const HEIGHTS_PER_FRAME = 1500;
/** most tufts of one kind */
const CAPACITY = 6000;

const isOnBlock = (x: number, z: number): boolean =>
  BLOCKS.some(({ size, position }) => {
    const [halfX, halfZ] = size.length === 2 ? [size[1] / 2, size[0]] : [size[0] / 2, size[2] / 2];
    return Math.abs(x - position[0]) < halfX && Math.abs(z - position[2]) < halfZ;
  });

/** Grass tufts around the creature, on the ground `groundAt` reports; none on soil, roads or obstacles. */
export function createMeadow(groundAt: (x: number, z: number) => number) {
  const root = new Group();
  const field = createTuftField(CAPACITY, FADE.from, FADE.to);
  root.add(...field.meshes);
  const center = { x: NaN, z: NaN };

  /** lays the meadow around (x, z), pausing between the costly parts; the old one shows until it is done */
  function* lay(x: number, z: number): Generator<void, void> {
    const reach = FADE.to + MAX_OFFSET;
    const soil = soilSpotsAround(x, z).filter((spot) => Math.hypot(spot.x - x, spot.z - z) < reach + spot.radius);
    const cells = Math.ceil((reach * 2) / CELL);
    const left = Math.floor((x - reach) / CELL) * CELL;
    const top = Math.floor((z - reach) / CELL) * CELL;
    const spots = meadowAround(x, z, reach).filter(
      (spot) => !isOnBlock(spot.x, spot.z) && !soil.some((patch) => Math.hypot(patch.x - spot.x, patch.z - spot.z) < patch.radius),
    );
    yield;
    const road = terrain().sampleMask('roadVis', left, top, CELL, cells);
    const isOnRoad = (atX: number, atZ: number): boolean =>
      (road[Math.round((atZ - top) / CELL) * (cells + 1) + Math.round((atX - left) / CELL)] ?? 0) > 0.3;
    const open = spots.filter((spot) => !isOnRoad(spot.x, spot.z));
    yield;

    const tufts: Tuft[] = [];
    for (const [index, { kind, x: atX, z: atZ, turn, size }] of open.entries()) {
      if (index > 0 && index % HEIGHTS_PER_FRAME === 0) yield;
      const position = new Vector3(atX - x, groundAt(atX - ORIGIN.x, atZ - ORIGIN.z), atZ - z);
      tufts.push({ kind, turn, size, position });
    }
    field.set(tufts);
    center.x = x;
    center.z = z;
  }

  let laying: Generator<void, void> | null = null;

  return {
    root,
    /** call every frame with the creature's local position */
    update(localX: number, localZ: number): void {
      const x = localX + ORIGIN.x;
      const z = localZ + ORIGIN.z;
      // the first one must be there at once
      if (Number.isNaN(center.x)) for (const _ of lay(x, z));
      else if (!laying && Math.hypot(x - center.x, z - center.z) > MAX_OFFSET) laying = lay(x, z);
      if (laying?.next().done) laying = null;
      root.position.set(center.x - ORIGIN.x, 0, center.z - ORIGIN.z);
      field.focus.set(localX, localZ);
    },
  };
}
