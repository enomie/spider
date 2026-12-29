/**
 * The states the trial animal can be in, played as the game plays them, each measured: climbing the course, a thin rod in
 * its way, a jump with its landing, a fall, a lost leg and healing, limp, lying on its back, getting up and the hand-over
 * to walking. Test support.
 */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';
import type { CreatureDefinition } from '../shared/creature-definition';
import { createObstacleCourse, LANES, type Block } from '../world/obstacle-course';
import { createTestFloor } from '../world/test-floor';
import { createCreatureVolume } from './body-volume';
import { createCreature, type Creature } from './creature';
import { createCreaturePostureSense } from './creature-posture';
import { createCreatureRagdoll, findCreatureStand, measureLegAngles, snapshotPose } from './creature-ragdoll';
import { createGetUp } from './get-up';
import type { MoveInput } from './move-input';
import { createPenetration } from './penetration';
import { WOLF_LIMBER } from './roll-over';

const FRAME = 1 / 60;
const AHEAD: MoveInput = { x: 0, z: 0.8 };
const UP = new Vector3(0, 1, 0);

export const TRIAL_STATES = ['logs', 'ceiling', 'gap', 'pillar', 'overhang', 'stairs', 'rod', 'jump', 'fall', 'lostLegs', 'limp', 'onBack', 'getUp', 'handOver'] as const;
export type TrialState = (typeof TRIAL_STATES)[number];

export interface TrialRun {
  /** meters, and of which part */
  depth: number;
  part: string;
  /** where the body ended, and milliseconds a tick of the movement took on average */
  end: Vector3;
  cost: number;
}

export async function playTrial(definition: CreatureDefinition, state: TrialState): Promise<TrialRun> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  createTestFloor(RAPIER, world);
  const reach = Math.max(...definition.legs.map((leg) => leg.segments.reduce((sum, s) => sum + s.length, 0)));
  const isCourse = state in LANES || state === 'jump' || state === 'fall';
  const rod: Block = { size: [reach * 0.03, reach * 4], position: [0, definition.stanceHeight * 1.4, reach * 2], rotation: [0, 0, Math.PI / 2] };
  createObstacleCourse(RAPIER, world, () => 0, isCourse ? undefined : state === 'rod' ? [rod] : []);
  world.step();
  const penetration = createPenetration(RAPIER, world);
  const run: TrialRun = { depth: 0, part: '', end: new Vector3(), cost: 0 };
  let ticks = 0;

  const lane = state in LANES ? LANES[state as keyof typeof LANES] : state === 'jump' ? LANES.logs : state === 'fall' ? LANES.ceiling : 0;
  const start = new Vector3(lane, 0, state === 'jump' ? 12 : 0);
  if (state === 'jump') start.y = 0.6;
  const creature = createCreature({ rapier: RAPIER, world, definition, position: start });
  let pose = creature.pose;
  const volume = createCreatureVolume(definition, pose);
  const judge = (): void => {
    volume.update(pose);
    const { depth, part } = penetration.deepest(volume.parts);
    if (depth > run.depth) Object.assign(run, { depth, part: `${part!.name}.${part!.segment}` });
    run.end.copy(pose.bodyNodes[0]!);
  };
  const walk = (of: Creature, seconds: number, input: MoveInput): void => {
    for (let time = 0; time < seconds; time += FRAME) {
      const before = performance.now();
      of.update(FRAME, input);
      run.cost += performance.now() - before;
      ticks++;
      judge();
    }
  };
  /** a copy turned `angle` about its long axis and held a little above the ground */
  const tipped = (angle: number) => {
    const copy = snapshotPose(creature.pose);
    const middle = copy.bodyNodes[0]!.clone();
    const over = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle);
    for (const point of [...copy.bodyNodes, ...copy.legs.flatMap((leg) => leg.points), ...copy.appendages.flatMap((a) => a.points)]) {
      point.sub(middle).applyQuaternion(over).add(middle).y += definition.stanceHeight;
    }
    for (const orientation of copy.bodyOrientations) orientation.premultiply(over);
    return copy;
  };

  if (state in LANES) {
    walk(creature, (state === 'logs' || state === 'ceiling' || state === 'gap' ? 30 : 20) / definition.movement.speed, AHEAD);
  } else if (state === 'rod') {
    walk(creature, 4, AHEAD);
  } else if (state === 'jump') {
    creature.jump(new Vector3(0.2, 0.9, 16.3), UP);
    walk(creature, 3, { x: 0, z: 0 });
    walk(creature, 1, AHEAD);
  } else if (state === 'fall') {
    walk(creature, 14 / definition.movement.speed, AHEAD);
    creature.letGo();
    walk(creature, 3, { x: 0, z: 0 });
  } else if (state === 'lostLegs') {
    for (const leg of [0, 2, 4, 6]) creature.sever(leg, leg === 0 ? 1 : 0);
    walk(creature, 2, AHEAD);
    creature.heal();
    walk(creature, 2, { x: 0, z: 0 });
  } else {
    const angle = state === 'limp' ? Math.PI / 3 : state === 'getUp' || state === 'handOver' ? 0.4 : Math.PI;
    pose = tipped(angle);
    const standing = measureLegAngles(definition, creature.pose);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose, limber: WOLF_LIMBER });
    const limp = (seconds: number): void => {
      for (let time = 0; time < seconds; time += FRAME) {
        ragdoll.update(FRAME);
        world.step();
        judge();
      }
    };
    limp(3);
    if (state === 'getUp' || state === 'handOver') {
      const sense = createCreaturePostureSense(RAPIER, world, definition);
      const gettingUp = createGetUp(ragdoll, standing, () => sense(pose));
      for (let time = 0; time < 10 && gettingUp.update(FRAME); time += FRAME) limp(FRAME);
      if (state === 'handOver') {
        const blend = ragdoll.takeLying(gettingUp.isStanding);
        const { position, heading } = findCreatureStand(pose);
        ragdoll.dispose();
        const fresh = createCreature({ rapier: RAPIER, world, definition, position: position.setY(0), heading });
        pose = fresh.pose;
        const rise = blend(pose, 0);
        for (let time = 0; time < 10 && !rise.isDone; time += FRAME) {
          rise.update(FRAME);
          judge();
        }
        walk(fresh, 1, AHEAD);
      }
    }
  }
  run.cost /= Math.max(1, ticks);
  world.free();
  return run;
}
