import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { MathUtils, Vector3 } from 'three';
import { validateDefinition, type CreatureDefinition } from '../shared/creature-definition';
import { solveLeg, type LegChain } from './leg-solver';

/** ray casts start this far above the start height and end as far below it */
const RAY_REACH = 10;

export interface LegPose {
  bodyNode: number;
  /** world positions from mount to foot */
  points: Vector3[];
}

export interface CreaturePose {
  /** radians, 0 = +z */
  heading: number;
  bodyNodes: Vector3[];
  legs: LegPose[];
}

export interface Creature {
  readonly definition: CreatureDefinition;
  readonly pose: CreaturePose;
  update(): void;
}

export interface CreatureOptions {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  definition: CreatureDefinition;
  position?: Vector3;
  heading?: number;
}

interface Leg {
  chain: LegChain;
  reach: number;
  angles: number[];
  foothold: Vector3;
  pose: LegPose;
}

const UP = new Vector3(0, 1, 0);

export function createCreature(options: CreatureOptions): Creature {
  const { rapier, world, definition } = options;
  const problems = validateDefinition(definition);
  if (problems.length > 0) throw new Error(`Invalid creature definition: ${problems.join('; ')}`);

  const position = options.position?.clone() ?? new Vector3();
  const heading = options.heading ?? 0;

  const legs: Leg[] = definition.legs.flatMap((pair) =>
    ([1, -1] as const).map((side) => {
      const [x, y, z] = pair.mount;
      const points = Array.from({ length: pair.segments.length + 1 }, () => new Vector3());
      return {
        chain: { mount: new Vector3(x * side, y, z), side, heading: pair.heading, segments: pair.segments },
        reach: pair.reach,
        angles: [],
        foothold: new Vector3(),
        pose: { bodyNode: pair.bodyNode, points },
      };
    }),
  );

  let behind = 0;
  const offsets = definition.body.map(({ spacing }) => -(behind += spacing));
  const pose: CreaturePose = {
    heading,
    bodyNodes: definition.body.map(() => new Vector3()),
    legs: legs.map((leg) => leg.pose),
  };

  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const target = new Vector3();

  const castDown = (point: Vector3): void => {
    ray.origin.x = point.x;
    ray.origin.y = position.y + RAY_REACH;
    ray.origin.z = point.z;
    const hit = world.castRay(ray, 2 * RAY_REACH, true);
    point.y = hit ? ray.origin.y - hit.timeOfImpact : position.y;
  };

  const update = (): void => {
    let height = 0;
    for (const leg of legs) {
      const theta = leg.chain.side * MathUtils.degToRad(leg.chain.heading);
      leg.foothold
        .set(Math.sin(theta) * leg.reach, 0, Math.cos(theta) * leg.reach)
        .add(leg.chain.mount);
      leg.foothold.z += offsets[leg.pose.bodyNode]!;
      leg.foothold.applyAxisAngle(UP, heading).add(position);
      castDown(leg.foothold);
      height += leg.foothold.y;
    }
    height = legs.length > 0 ? height / legs.length : position.y;

    pose.bodyNodes.forEach((node, i) => {
      node.set(0, 0, offsets[i]!).applyAxisAngle(UP, heading).add(position);
      node.y = height + definition.stanceHeight;
    });

    for (const leg of legs) {
      const node = pose.bodyNodes[leg.pose.bodyNode]!;
      target.subVectors(leg.foothold, node).applyAxisAngle(UP, -heading);
      solveLeg(leg.chain, target, leg.angles, leg.pose.points);
      for (const point of leg.pose.points) point.applyAxisAngle(UP, heading).add(node);
    }
  };

  update();
  return { definition, pose, update };
}
