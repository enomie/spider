/** How one gets up depends on how it lies: only from its back does it turn over, else it just pushes itself up. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestFloor } from '../../world/test-floor';
import { CHIMPANZEE } from '../../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../../shared/skeleton/chimpanzee-motion';
import { HUMANOID } from '../../shared/skeleton/humanoid';
import { TIGER } from '../../shared/skeleton/tiger';
import { TIGER_MOTION } from '../../shared/skeleton/tiger-motion';
import { createGecko } from './gecko-walker';
import { createLocomotion } from './locomotion';
import { createQuadrupedRise, lieOnBelly } from './quadruped-rise';
import { buildSkeleton, type Segment, type SegmentPose } from './skeleton';
import { findStand } from './stand';
import { createUpright } from './upright';
import { createUprightRise } from './upright-rise';

const FRAME = 1 / 60;
const HEADING = 1;
const UP = new Vector3(0, 1, 0);

interface Animal {
  create: (world: RAPIER.World, position: Vector3, heading: number) => { segments: readonly Segment[]; pose(): SegmentPose[] };
  size: number;
  isUpright?: boolean;
}

const onFourPaws = (definition: typeof TIGER, animal: typeof TIGER_MOTION): Animal['create'] => (world, position, heading) => {
  const segments = buildSkeleton(definition);
  return { segments, pose: createLocomotion({ rapier: RAPIER, world, definition, animal, segments, position, heading }).pose };
};

const ANIMALS: Record<string, Animal> = {
  tiger: { create: onFourPaws(TIGER, TIGER_MOTION), size: 1 },
  chimpanzee: { create: onFourPaws(CHIMPANZEE, CHIMPANZEE_MOTION), size: 1 },
  gecko: {
    create: (world, position, heading) => {
      const gecko = createGecko(RAPIER, world, position, undefined, heading);
      return { segments: gecko.segments, pose: () => gecko.pose() };
    },
    size: 0.1,
  },
  humanoid: {
    create: (world, position, heading) => {
      const segments = buildSkeleton(HUMANOID);
      const upright = createUpright({ rapier: RAPIER, world, definition: HUMANOID, segments, position, heading });
      return { segments, pose: () => upright.pose() };
    },
    size: 1,
    isUpright: true,
  },
};

/** how far it is rolled about its length, from its belly */
const POSTURES = { belly: 0, 'left side': Math.PI / 2, 'right side': -Math.PI / 2, back: Math.PI };

/** laid flat, head toward `HEADING`, rolled and set down on the floor */
function lay(segments: readonly Segment[], standing: readonly SegmentPose[], roll: number, isUpright: boolean): SegmentPose[] {
  const ahead = new Vector3(Math.sin(HEADING), 0, Math.cos(HEADING));
  const flat = isUpright ? new Quaternion().setFromUnitVectors(UP, ahead) : new Quaternion();
  const turn = new Quaternion().setFromAxisAngle(ahead, roll).multiply(flat);
  const pivot = standing[0]!.start;
  const poses = (isUpright || roll ? standing : lieOnBelly(segments, standing, 0)).map(({ start, end, orientation }) => ({
    start: start.clone().sub(pivot).applyQuaternion(turn).add(pivot),
    end: end.clone().sub(pivot).applyQuaternion(turn).add(pivot),
    orientation: turn.clone().multiply(orientation),
  }));
  const lowest = Math.min(...poses.flatMap(({ start, end }, i) => [start.y - segments[i]!.definition.thickness[0], end.y - segments[i]!.definition.thickness[1]]));
  for (const { start, end } of poses) {
    start.y -= lowest;
    end.y -= lowest;
  }
  return poses;
}

describe.each(Object.entries(ANIMALS))('%s getting up by how it lies', (_, { create, size, isUpright = false }) => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it.each(Object.entries(POSTURES))('from its %s', (posture, roll) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
    const walker = create(world, new Vector3(), HEADING);
    const { segments } = walker;
    const chest = segments.findIndex((s) => s.id === 'chest');
    const pelvis = segments.findIndex((s) => s.id === 'pelvis');
    const lying = lay(segments, create(world, new Vector3(), HEADING).pose(), roll, isUpright);
    const { position, heading } = findStand(segments, lying);
    expect(Math.cos(heading - HEADING)).toBeGreaterThan(0.8);
    const standing = create(world, position.clone().setY(0), heading).pose();
    const rise = (isUpright ? createUprightRise : createQuadrupedRise)({ segments, lying, standing, ground: 0, scale: size });

    const back = (poses: readonly SegmentPose[]) => new Vector3(0, 0, -1).applyQuaternion(poses[chest]!.orientation);
    /** how far a hand or foot reaches beyond the back */
    const overBack = (poses: readonly SegmentPose[]) =>
      Math.max(...segments.flatMap(({ definition }, i) =>
        definition.part === 'leg' ? [poses[i]!.end.clone().sub(poses[chest]!.end).dot(back(poses))] : []));
    // crouched on its belly the knees of a four legged one stand up beside its back
    const crouched = isUpright ? standing : lieOnBelly(segments, standing, 0);
    const allowed = Math.max(overBack(lying), overBack(standing), overBack(crouched), 0) + segments[chest]!.definition.thickness[0];
    let highest = back(rise.update(0)).y;
    for (let i = 0; i < 600 && !rise.isDone; i++) {
      const last = rise.update(FRAME);
      const along = last[chest]!.end.clone().sub(last[pelvis]!.start);
      // the head stays where it lay; upright, the trunk then points nowhere along the floor
      if (Math.hypot(along.x, along.z) > 0.5 * along.length()) expect(Math.cos(Math.atan2(along.x, along.z) - HEADING)).toBeGreaterThan(0.8);
      const up = back(last).y;
      if (posture !== 'back') {
        // never toward its back: upright the back ends level, so from the belly it only tips up to that
        expect(up).toBeGreaterThan(Math.min(highest, isUpright ? 0 : 0.85) - 0.05);
        if (!isUpright) highest = Math.max(highest, up);
        expect(overBack(last)).toBeLessThan(allowed);
      }
      // from its back it is on its belly before it pushes up
      if (isUpright && posture === 'back') highest = Math.max(highest, up);
    }
    expect(rise.isDone).toBe(true);
    if (posture === 'back' && isUpright) expect(highest).toBeGreaterThan(0.8);
  });
});
