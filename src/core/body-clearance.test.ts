import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Matrix4, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { nodeThicknesses } from '../shared/creature-definition';
import { createTestFloor } from '../world/test-floor';
import { expandAppendages } from './appendage';
import { createCreature, TICK, type Creature } from './creature';
import { SAMPLE_PRESETS } from './sample-presets';

/** how far a drawn part may dip into the floor before it shows */
const TOLERANCE = 0.015;

describe('body clearance', () => {
  let world: RAPIER.World;
  beforeAll(async () => {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    createTestFloor(RAPIER, world);
    world.step();
  });

  const matrix = new Matrix4();
  /** height of the lowest point of any body ellipsoid or appendage joint above the flat floor */
  const lowest = ({ definition, pose }: Creature): number => {
    const bodies = definition.body.map(({ size }, i) => {
      const e = matrix.makeRotationFromQuaternion(pose.bodyOrientations[i]!).elements;
      return pose.bodyNodes[i]!.y - Math.hypot(e[1]! * size[0], e[5]! * size[1], e[9]! * size[2]) / 2;
    });
    const joints = expandAppendages(definition).flatMap(({ definition: appendage }, i) =>
      nodeThicknesses(appendage)
        .slice(1)
        .map((thickness, j) => pose.appendages[i]!.points[j + 1]!.y - thickness),
    );
    return Math.min(...bodies, ...joints);
  };

  it.each(SAMPLE_PRESETS.map((preset) => [preset.id, preset] as const))(
    'keeps %s out of the floor while charging, jumping and landing',
    (_id, definition) => {
      const creature = createCreature({ rapier: RAPIER, world, definition, position: new Vector3(30, 0, 0) });
      let least = Infinity;
      const run = (seconds: number) => {
        for (let time = 0; time < seconds; time += TICK) {
          creature.update(TICK);
          least = Math.min(least, lowest(creature));
        }
      };
      creature.charge();
      run(1.5);
      creature.release();
      run(3);
      expect(least).toBeGreaterThan(-TOLERANCE);
    },
  );
});
