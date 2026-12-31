/** The shaped body in motion, on a floor of its own: what each figure can do. */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { BoxGeometry, Group, Mesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { ANIMAL_KINDS } from '../app/animal-kinds';
import { MAGNIFIED_GECKO } from '../app/body-library';
import { mirrorBodyNet } from '../core/skeleton/body-net';
import type { BindSkeleton } from '../core/skeleton/body-fit';
import { createLocomotion } from '../core/skeleton/locomotion';
import { HUMANOID_ALL_FOURS_MOTION, HUMANOID_ON_ALL_FOURS } from '../shared/skeleton/humanoid-all-fours';
import { RADIANS } from '../core/math';
import { createBodyVisual } from '../render/skeleton/body-visual';
import { createSkeletonVisual } from '../render/skeleton/skeleton-visual';
import type { FigureColors } from '../shared/skeleton/body-palette';
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { GECKO_MOTION } from '../shared/skeleton/gecko-motion';
import { buildSkeleton } from '../core/skeleton/skeleton';
import { createTiger } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { createTestFloor } from '../world/test-floor';
import type { Figure } from './subjects';
import { GRAVITY } from '../shared/constants';
import type { BodyNet } from '../shared/skeleton/body-net-types';

export const MOVEMENTS = {
  tiger: ['walk', 'gallop', 'climb'],
  gecko: ['walk', 'run', 'climb'],
  chimpanzee: ['walk', 'run', 'climb'],
  humanoid: ['walk', 'run', 'jump', 'climb'],
} as const;
export type Movement = (typeof MOVEMENTS)[Figure][number];

/** longer steps would tear the movement apart */
const LONGEST_STEP = 1 / 30;
/** seconds after which a movement starts over */
const LENGTH: Record<Figure, Partial<Record<Movement, number>>> = {
  tiger: { walk: 30, gallop: 20, climb: 7 },
  gecko: { walk: 30, run: 15, climb: 9 },
  chimpanzee: { walk: 30, run: 15, climb: 9 },
  humanoid: { walk: 30, run: 15, jump: 9, climb: 12 },
};
/** how high and how far ahead the wall to climb stands */
const WALLS = { tiger: { height: 8, depth: 1 }, gecko: { height: 8, depth: 1 }, chimpanzee: { height: 4, depth: 1 }, humanoid: { height: 4, depth: 3 } } as const;
const WALL_WIDTH = 6;
const WALL_AHEAD = 3;
/** a jump: how often, and how long it gathers itself */
const JUMP = { every: 3, coil: 0.6 };

export async function createPreview(figure: Figure, net: BodyNet, bind: BindSkeleton, movement: Movement, colors?: FigureColors) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  const root = new Group();
  const wallMaterial = new MeshStandardNodeMaterial({ color: 0x6a665f, roughness: 0.9 });
  const { height, depth } = WALLS[figure];
  const wallShape = new BoxGeometry(WALL_WIDTH, height, depth);
  if (movement === 'climb') {
    const z = WALL_AHEAD + depth / 2;
    world.createCollider(RAPIER.ColliderDesc.cuboid(WALL_WIDTH / 2, height / 2, depth / 2).setTranslation(0, height / 2, z));
    const wall = new Mesh(wallShape, wallMaterial);
    wall.position.set(0, height / 2, z);
    root.add(wall);
  }
  world.step();

  const body = createBodyVisual(mirrorBodyNet(net, bind.segments), bind.poses, colors, figure === 'humanoid' ? undefined : ANIMAL_KINDS[figure].coat && { coat: ANIMAL_KINDS[figure].coat, segments: bind.segments });
  root.add(body.root);
  // an animal's eyes and claws are not part of its body; the humanoid brings its eyes along
  const skeleton = figure !== 'humanoid' ? createSkeletonVisual(bind.segments, ANIMAL_KINDS[figure].colors) : undefined;
  if (skeleton) {
    skeleton.showBones(false);
    root.add(skeleton.root);
  }

  // the gecko moves here as large as it is shaped, so it walks like a big one
  const startAnimal = () => {
    const [definition, animal] =
      figure === 'gecko' ? [MAGNIFIED_GECKO, GECKO_MOTION] : figure === 'chimpanzee' ? [CHIMPANZEE, CHIMPANZEE_MOTION] : [createTiger(), TIGER_MOTION];
    const quadruped = createLocomotion({ rapier: RAPIER, world, definition, animal, segments: bind.segments, position: new Vector3() });
    return {
      center: quadruped.center,
      update(dt: number): void {
        quadruped.update(dt, { x: 0, z: 1, isSprinting: movement === 'gallop' || movement === 'run' });
        const poses = quadruped.pose();
        body.update(poses);
        skeleton!.update(
          poses,
          quadruped.paws.filter((paw) => paw.claws > 0).map((paw) => ({ toes: paw.chain.toes, into: paw.normal.clone().negate(), amount: paw.claws })),
        );
      },
    };
  };

  const startHumanoid = () => {
    const walker = createLocomotion({
      rapier: RAPIER, world, definition: HUMANOID_ON_ALL_FOURS, animal: HUMANOID_ALL_FOURS_MOTION,
      segments: buildSkeleton(HUMANOID_ON_ALL_FOURS), anatomy: bind.segments, position: new Vector3(),
    });
    // jumping and climbing are done on all fours, as by every backboned animal
    if (movement !== 'jump' && movement !== 'climb') walker.startUpright(HUMANOID_ALL_FOURS_MOTION.rearsTo * RADIANS);
    let time = 0;
    let isCharging = false;
    let hasClimbed = false;
    return {
      center: walker.center,
      update(dt: number): void {
        time += dt;
        if (movement === 'jump') {
          const isDue = time % JUMP.every > JUMP.every - JUMP.coil;
          if (isDue) walker.charge();
          else if (isCharging) walker.release();
          isCharging = isDue;
        }
        // it stops before the wall; there the jump key takes hold of it
        if (movement === 'climb' && !hasClimbed && time > 1 && walker.speed < 0.05 && !walker.isAirborne) walker.release();
        hasClimbed ||= walker.isClimbing;
        // over the top it stays
        const isDone = hasClimbed && !walker.isClimbing;
        walker.update(dt, { x: 0, z: movement === 'jump' || isDone ? 0 : 1, isSprinting: movement === 'run' });
        body.update(walker.pose());
      },
    };
  };

  const start = figure === 'humanoid' ? startHumanoid : startAnimal;
  let walker = start();
  let time = 0;

  return {
    root,
    setStatus: body.setStatus,
    get center(): Readonly<Vector3> {
      return walker.center;
    },
    update(dt: number): void {
      const step = Math.min(dt, LONGEST_STEP);
      time += step;
      if (time > LENGTH[figure][movement]!) {
        time = 0;
        walker = start();
      }
      walker.update(step);
    },
    dispose(): void {
      body.dispose();
      skeleton?.dispose();
      wallShape.dispose();
      wallMaterial.dispose();
      root.removeFromParent();
      world.free();
    },
  };
}
