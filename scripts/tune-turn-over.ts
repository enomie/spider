/**
 * Searches the leg moves a creature turns over with, and counts from how many lies on its back they work.
 * Run: node scripts/tune-turn-over.mjs <animal id | all> [generations]
 */
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { createCreature } from '../src/core/creature';
import { createCreatureRagdoll, snapshotPose } from '../src/core/creature-ragdoll';
import { toLimbBody } from '../src/core/skeleton/limb-body';
import { layOnBack } from '../src/core/skeleton/on-back';
import { createSkeletonRagdoll } from '../src/core/skeleton/skeleton-ragdoll';
import { createTurnOver, type TurnOverMoves } from '../src/core/turn-over';
import { createWalker } from '../src/app/animal-walkers';
import type { AnimalName } from '../src/app/animals';
import { PRESETS } from '../src/shared/presets';
import { createTestFloor } from '../src/world/test-floor';

const FRAME = 1 / 60;
/** size of tiger and humanoid against a big animal */
const SCALE = 1;
const LIMBER = { waist: { bend: 25, twist: 30 }, femurMin: -90 };
/** out, out of the back, toward the head; then strength, tone, stroke, draw */
const AIM = [[-0.6, 1.1], [-1.1, 1.1], [-0.9, 0.9]] as const;
const RANGES = [...Array.from({ length: 8 }, () => AIM).flat(), [1, 16], [0, 12], [0.15, 0.9], [0.2, 0.9]] as const;

const toMoves = (v: readonly number[]): TurnOverMoves => ({
  groups: [0, 1, 2, 3].map((g) => ({ push: v.slice(g * 6, g * 6 + 3), draw: v.slice(g * 6 + 3, g * 6 + 6) })),
  strength: v[24]!, tone: v[25]!, stroke: v[26]!, draw: v[27]!,
});

/** a body lying on its back on flat ground, `k` picking tilt, pitch and heading */
function lie(world: RAPIER.World, id: string, k: number) {
  const random = (n: number) => ((Math.sin(k * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1;
  const skew = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (random(2) - 0.5) * 0.4)
    .premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (random(1) - 0.5) * 0.7))
    .premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random(3) * Math.PI * 2));
  const turnAbout = (middle: Vector3, turn: Quaternion, lift: number) => (p: Vector3) => {
    p.sub(middle).applyQuaternion(turn).add(middle).y += lift;
    return p;
  };
  const definition = PRESETS.find((d) => d.id === id);
  if (definition) {
    const pose = snapshotPose(createCreature({ rapier: RAPIER, world, definition }).pose);
    const over = skew.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));
    const put = turnAbout(pose.bodyNodes[0]!.clone(), over, definition.stanceHeight * 1.5);
    for (const p of [...pose.bodyNodes, ...pose.legs.flatMap((l) => l.points), ...pose.appendages.flatMap((a) => a.points)]) put(p);
    for (const q of pose.bodyOrientations) q.premultiply(over);
    const ragdoll = createCreatureRagdoll({ rapier: RAPIER, world, definition, pose, limber: LIMBER });
    return { body: ragdoll.body, muscles: ragdoll.muscles };
  }
  const name = id as AnimalName;
  const { walker, segments } = createWalker(name, { rapier: RAPIER, world, proportions: { size: 1, legs: 1, trunk: 1 }, position: new Vector3(), heading: 0 });
  const standing = walker.pose();
  const poses = layOnBack(segments, standing, 0, 0);
  const put = turnAbout(poses[0]!.start.clone(), skew, 0.1 * SCALE);
  for (const p of poses) {
    put(p.start);
    put(p.end);
    p.orientation.premultiply(skew);
  }
  const ragdoll = createSkeletonRagdoll({ rapier: RAPIER, world, segments, scale: SCALE, poses });
  return { body: toLimbBody(segments, standing, 0), muscles: ragdoll };
}

function attempt(id: string, moves: TurnOverMoves, k: number): number {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  createTestFloor(RAPIER, world);
  world.step();
  const { body, muscles } = lie(world, id, k);
  for (let i = 0; i < 150; i++) muscles.update(FRAME);
  const turn = createTurnOver(body, muscles, moves);
  let most = -1;
  for (let t = 0; t < 10 && turn.update(FRAME); t += FRAME) {
    muscles.update(FRAME);
    most = Math.max(most, turn.up);
  }
  // it has to stay there once it aims no further
  for (let i = 0; i < 60; i++) muscles.update(FRAME);
  const up = turn.up;
  world.free();
  return up > 0.6 ? 1 : 0.4 * (Math.max(most, up) + 1) / 2;
}

/** one set of moves for all of them */
const ANIMALS = ['wolfSpider', 'shoreCrab', 'tiger', 'humanoid'];

async function main() {
  await RAPIER.init();
  if (process.env.WORKER) {
    process.on('message', ({ n, v, lies }: { n: number; v: number[]; lies: [string, number][] }) => {
      const scores = lies.map(([id, k]) => attempt(id, toMoves(v), k));
      process.send!({ n, scores });
    });
    return;
  }
  const ids = process.argv[2] === 'all' ? ANIMALS : [process.argv[2]!];
  const generations = Number(process.argv[3] ?? 30);
  const workers = Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => fork(process.argv[1]!, { env: { ...process.env, WORKER: '1' } }));
  const run = async (vectors: number[][], lies: [string, number][]) => {
    const out: number[][] = new Array(vectors.length);
    let next = 0;
    await Promise.all(workers.map(async (worker) => {
      while (next < vectors.length) {
        const n = next++;
        worker.send({ n, v: vectors[n], lies });
        await new Promise<void>((done) => worker.once('message', (m: { n: number; scores: number[] }) => { out[m.n] = m.scores; done(); }));
      }
    }));
    return out;
  };
  const mean = (s: number[]) => s.reduce((a, b) => a + b, 0) / s.length;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  const clamp = (x: number, i: number) => Math.min(RANGES[i]![1], Math.max(RANGES[i]![0], x));
  const centre = RANGES.map(([a, b]) => (a + b) / 2);
  const spread = RANGES.map(([a, b]) => (b - a) / 3);
  let best = { score: -1, v: centre };
  for (let g = 0; g < generations; g++) {
    const population = Array.from({ length: 56 }, () => centre.map((c, i) => clamp(c + gauss() * spread[i]!, i)));
    if (g > 0) population[0] = best.v;
    // new lies every generation, so it does not learn a few by heart
    const lies = ids.flatMap((id) => Array.from({ length: 8 / ids.length }, (_, i): [string, number] => [id, g * 8 + i]));
    const scores = (await run(population, lies)).map(mean);
    const ranked = population.map((v, i) => ({ v, score: scores[i]! })).sort((a, b) => b.score - a.score);
    const elite = ranked.slice(0, 12);
    centre.forEach((_, i) => {
      const at = mean(elite.map((e) => e.v[i]!));
      spread[i] = Math.max((RANGES[i]![1] - RANGES[i]![0]) / 40, Math.sqrt(mean(elite.map((e) => (e.v[i]! - at) ** 2))) * 1.1);
      centre[i] = at;
    });
    best = ranked[0]!;
    console.log(`generation ${g}: best ${best.score.toFixed(2)}, elite ${mean(elite.map((e) => e.score)).toFixed(2)}`);
    // measured on lies the search never sees
    if (g % 5 === 4 || g === generations - 1) {
      const test = ids.flatMap((id) => Array.from({ length: 24 }, (_, i): [string, number] => [id, 100_000 + i]));
      const results = await run([centre, best.v], test);
      const wins = results.map((s) => s.filter((x) => x === 1).length);
      const k = wins[0]! >= wins[1]! ? 0 : 1;
      console.log(ids.map((id, n) => `${id} ${results[k]!.slice(n * 24, n * 24 + 24).filter((x) => x === 1).length}/24`).join(', '));
      writeFileSync(`${process.env.OUT ?? '.'}/turn-over-${process.argv[2]}.json`, JSON.stringify({ wins: wins[k], moves: toMoves([centre, best.v][k]!) }));
    }
  }
  workers.forEach((w) => w.kill());
}

void main();
