/** Every body in every state among obstacles, measured: how deep any part of its volume gets. Test support. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Vector3 } from 'three';
import { createWalker } from '../app/animal-walkers';
import { ANIMAL_NAMES, type AnimalName } from '../app/animals';
import { GRAVITY } from '../shared/constants';
import type { CreatureDefinition } from '../shared/creature-definition';
import { PRESETS } from '../shared/presets';
import { createObstacleCourse, type Block } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreatureVolume } from './body-volume';
import { createCreature } from './creature';
import { createCreatureRagdoll, snapshotPose } from './creature-ragdoll';
import type { MoveInput } from './move-input';
import { createPenetration } from './penetration';
import { layOnBack } from './skeleton/on-back';
import { createSkeletonRagdoll } from './skeleton/skeleton-ragdoll';
import { createSkeletonVolume } from './skeleton/skeleton-volume';

const DT = 1 / 60;
/** seconds left out at the start: a body put down among obstacles is pushed out over some ticks */
const SETTLE = 0.3;
const SEGMENT_LEGS: Record<AnimalName, number> = { tiger: 0.7, chimpanzee: 0.6, gecko: 0.07, humanoid: 0.9, humanoidAllFours: 0.9 };

export const STATES = ['stand', 'walk', 'turn', 'climb', 'jump', 'limp', 'onBack'] as const;
export type State = (typeof STATES)[number];

export const PENETRATION_BODIES: readonly string[] = [...PRESETS.map(({ id }) => id), ...ANIMAL_NAMES];

export interface Depth {
  /** meters */
  depth: number;
  part: string;
}

/** in leg lengths `l`: stones to walk over, a thin rod and a low beam across the way, a wall further on */
function obstacles(l: number, state: State): Block[] {
  if (state === 'climb') return [{ size: [6, 8, 0.5], position: [0, 4, l + 0.25] }];
  // beside where it lies down, and where a jump comes down
  if (state === 'limp' || state === 'onBack') return [{ size: [l * 0.3, l * 0.2, l * 0.3], position: [l * 0.6, l * 0.05, 0], rotation: [0.4, 0.6, 0.3] }];
  if (state === 'jump') return [{ size: [l * 0.6, l * 0.2, l * 0.6], position: [0, l * 0.05, l * 3], rotation: [0.3, 0.6, 0.2] }];
  return [
    ...Array.from({ length: 12 }, (_, i): Block => ({
      size: [l * 4, l * (0.08 + 0.06 * ((i * 7) % 3)), l * 0.25],
      position: [0, 0, l * (0.9 + i * 0.8)],
    })),
    // thin: a rod as high as the belly, and a sharp edge
    { size: [l * 0.03, l * 4], position: [0, l * 0.3, l * 2.1], rotation: [0, 0, Math.PI / 2] },
    { size: [l * 4, l * 0.04, l * 0.04], position: [0, l * 0.2, l * 4.5], rotation: [Math.PI / 4, 0, 0] },
  ];
}

const SECONDS: Record<State, number> = { stand: 2, walk: 4, turn: 4, climb: 4, jump: 3, limp: 3, onBack: 3 };
const inputOf = (state: State, time: number): MoveInput => {
  if (state === 'walk' || state === 'climb') return { x: 0, z: 1 };
  if (state === 'turn') return time % 2 < 1 ? { x: 1, z: 0 } : { x: -1, z: 0.3 };
  return { x: 0, z: 0 };
};

/** the deepest any part gets in one state of one body; `edit` changes a creature, as for a run without the resolver */
export async function measurePenetration(id: string, state: State, edit: (d: CreatureDefinition) => CreatureDefinition = (d) => d): Promise<Depth> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  const preset = PRESETS.find((d) => d.id === id);
  const length = preset ? Math.max(...preset.legs.map((leg) => leg.segments.reduce((sum, s) => sum + s.length, 0))) : SEGMENT_LEGS[id as AnimalName];
  createObstacleCourse(RAPIER, world, () => 0, obstacles(length, state));
  world.step();
  const penetration = createPenetration(RAPIER, world);
  const worst: Depth = { depth: 0, part: '' };
  const judge = (parts: Parameters<typeof penetration.deepest>[0], time: number): void => {
    // a body that starts to fall may start anywhere, it is judged from the first tick
    if (time < SETTLE) return;
    const { depth, part } = penetration.deepest(parts);
    if (depth > worst.depth) Object.assign(worst, { depth, part: part!.name });
  };
  const run = (tick: (time: number) => void): void => {
    for (let time = 0; time < SECONDS[state]; time += DT) tick(time);
  };

  if (preset) {
    const definition = edit(preset);
    const creature = createCreature({ rapier: RAPIER, world, definition });
    const volume = createCreatureVolume(definition, creature.pose);
    if (state === 'limp' || state === 'onBack') {
      const pose = snapshotPose(creature.pose);
      const middle = pose.bodyNodes[0]!.clone();
      // tipped onto its back, or aside, and let fall
      const axis = new Vector3(0, 0, 1);
      const angle = state === 'onBack' ? Math.PI : Math.PI / 3;
      for (const point of [...pose.bodyNodes, ...pose.legs.flatMap((leg) => leg.points), ...pose.appendages.flatMap(({ points }) => points)]) {
        point.sub(middle).applyAxisAngle(axis, angle).add(middle).y += definition.stanceHeight;
      }
      for (const orientation of pose.bodyOrientations) orientation.premultiply(orientation.clone().identity().setFromAxisAngle(axis, angle));
      const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose });
      run((time) => {
        ragdoll.update(DT);
        world.step();
        volume.update(pose);
        judge(volume.parts, time);
      });
      ragdoll.dispose();
    } else {
      run((time) => {
        if (state === 'jump') {
          if (time >= SETTLE && time < 1) creature.charge();
          else if (time >= 1 && time < 1 + DT) creature.release({ point: new Vector3(0, 0, length * 3), normal: new Vector3(0, 1, 0) });
        }
        creature.update(DT, inputOf(state, time));
        volume.update(creature.pose);
        judge(volume.parts, time);
      });
    }
  } else {
    const { walker, segments } = createWalker(id as AnimalName, {
      rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0,
    });
    const volume = createSkeletonVolume(segments);
    if (state === 'limp' || state === 'onBack') {
      const standing = walker.pose();
      const poses = state === 'onBack' ? layOnBack(segments, standing, 0, 0) : standing;
      const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, poses, before: poses, dt: DT });
      run((time) => {
        ragdoll.update(DT);
        world.step();
        volume.update(ragdoll.pose());
        judge(volume.parts, time);
      });
      ragdoll.dispose();
    } else {
      run((time) => {
        if (state === 'jump') {
          if (time >= SETTLE && time < 1) walker.charge();
          else if (time >= 1 && time < 1 + DT) walker.release(new Vector3(0, 0, length * 3), new Vector3(0, 1, 0));
        }
        walker.update(DT, inputOf(state, time));
        volume.update(walker.pose());
        judge(volume.parts, time);
      });
    }
  }
  world.free();
  return worst;
}
