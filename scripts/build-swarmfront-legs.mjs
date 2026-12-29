#!/usr/bin/env node
// Builds the legs of the SwarmFront uniform from the base legs: combat trousers and boots as one surface. It overwrites
// the variant, shapes made in the body editor included. Run from any folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../src/shared/skeleton/bodies', import.meta.url));
const old = JSON.parse(readFileSync(`${dir}/humanoid-legs.json`, 'utf8'));

// hips and crotch keep the base shape: rows of the waist, its triangles and the first ring of the leg
const HIPS = 26;
const WAIST = [0, 1, 2, 3, 4];
const BELT = [5, 6, 7, 8, 9];
const points = old.points.slice(0, HIPS).map((q) => ({ ...q, p: [...q.p] }));
// the belt stands out a little below the seam, which stays where the torso has it
for (const i of BELT) points[i].p = [points[i].p[0] * 1.04, points[i].p[1], points[i].p[2] * 1.04];
const triangles = old.triangles
  .filter((t) => t.slice(0, 3).every((i) => i < HIPS))
  .map(([a, b, c]) => [a, b, c, [a, b, c].every((i) => WAIST.includes(i) || BELT.includes(i)) ? 'black' : 'charcoal']);

// a ring of the leg has eight points: front, then over the outer side to the back and the inner side
const AROUND = 8;
const baseRings = [];
for (let i = 18; i + AROUND <= old.points.length; i += AROUND) baseRings.push(old.points.slice(i, i + AROUND));

/** bone weights of a column of the base leg at a height, so the new surface bends like the base one */
const weightsAt = (column, y) => {
  const chain = baseRings.slice(0, -1).map((ring) => ring[column]);
  const below = chain.findIndex((q) => q.p[1] <= y);
  if (below === 0) return chain[0].w;
  if (below < 0) return chain.at(-1).w;
  const [high, low] = [chain[below - 1], chain[below]];
  const share = (high.p[1] - y) / (high.p[1] - low.p[1]);
  const sum = new Map();
  for (const [q, part] of [[high, 1 - share], [low, share]]) {
    for (const [bone, weight] of q.w) sum.set(bone, (sum.get(bone) ?? 0) + weight * part);
  }
  return [...sum].filter(([, weight]) => weight > 0.005).map(([bone, weight]) => [bone, Math.round(weight * 1e4) / 1e4]);
};

const add = (p, w) => points.push({ p: p.map((v) => Math.round(v * 1e4) / 1e4), w }) - 1;

/** an oval ring: middle of the leg, half width, reach to the front and the back */
const oval = (y, x, width, front, back, z = 0) => {
  const d = 0.72;
  return [
    [0, front], [d, front * d], [1, 0], [d, -back * d], [0, -back], [-d, -back * d], [-1, 0], [-d, front * d],
  ].map(([across, deep], k) => add([x + across * width, y, z + deep], weightsAt(k, y)));
};

/** the eight points given one by one, as x and z around the foot */
const outline = (ys, xz) => xz.map(([x, z], k) => add([x, ys[k] ?? ys, z], weightsAt(k, ys[k] ?? ys)));

const band = (upper, lower, color) => {
  for (let k = 0; k < AROUND; k++) {
    const next = (k + 1) % AROUND;
    const paint = typeof color === 'function' ? color(k) : color;
    triangles.push([upper[k], lower[k], lower[next], paint], [upper[k], lower[next], upper[next], paint]);
  }
};
// the knee pad covers the two faces at the front
const isPad = (k) => k === 0 || k === AROUND - 1;
const withPad = (k) => (isPad(k) ? 'gray' : 'charcoal');

// the first ring of the thigh, a little looser than the base
const thigh = Array.from({ length: AROUND }, (_, k) => 18 + k);
for (const i of thigh) points[i].p = [0.1 + (points[i].p[0] - 0.1) * 1.06, points[i].p[1], points[i].p[2] * 1.08];

const trousers = [
  thigh,
  oval(0.66, 0.102, 0.076, 0.092, 0.092),
  oval(0.56, 0.101, 0.066, 0.071, 0.078),
  oval(0.5, 0.097, 0.064, 0.072, 0.072),
  oval(0.44, 0.095, 0.064, 0.068, 0.084),
  oval(0.3, 0.094, 0.064, 0.064, 0.084),
  // the leg bags out over the boot
  oval(0.248, 0.094, 0.074, 0.076, 0.082),
];
// the pad stands out at the front of the knee
for (const [ring, reach] of [[2, 0.016], [3, 0.02], [4, 0.014]]) {
  for (const k of [7, 0, 1]) points[trousers[ring][k]].p[2] += reach;
}
band(trousers[0], trousers[1], 'charcoal');
band(trousers[1], trousers[2], 'charcoal');
band(trousers[2], trousers[3], withPad);
band(trousers[3], trousers[4], withPad);
band(trousers[4], trousers[5], 'charcoal');
band(trousers[5], trousers[6], 'charcoal');

// boot: the trousers go in at its top, then shaft, foot and a sole that stands out a little
const shaft = oval(0.212, 0.094, 0.058, 0.062, 0.064);
const ankle = oval(0.102, 0.095, 0.052, 0.062, 0.062);
const foot = outline([0.066, 0.064, 0.064, 0.07, 0.076, 0.07, 0.064, 0.064], [
  [0.109, 0.165], [0.152, 0.138], [0.157, 0.072], [0.14, -0.047], [0.099, -0.07], [0.06, -0.048], [0.052, 0.07], [0.065, 0.148],
]);
const SOLE = [
  [0.11, 0.19], [0.162, 0.158], [0.169, 0.08], [0.149, -0.052], [0.099, -0.08], [0.052, -0.053], [0.044, 0.078], [0.056, 0.168],
];
const welt = outline(0.026, SOLE);
const floor = outline(0.001, SOLE);
band(trousers[6], shaft, 'charcoal');
band(shaft, ankle, 'black');
band(ankle, foot, 'black');
band(foot, welt, 'black');
band(welt, floor, 'gray');
// underneath
for (const [a, b, c] of [[0, 2, 1], [0, 6, 2], [0, 7, 6], [6, 3, 2], [6, 5, 3], [5, 4, 3]]) {
  triangles.push([floor[a], floor[b], floor[c], 'black']);
}

// no holes: only the waist seam and the middle line stay open
const halfEdges = new Set(triangles.flatMap(([a, b, c]) => [`${a},${b}`, `${b},${c}`, `${c},${a}`]));
const open = [...halfEdges].map((e) => e.split(',').map(Number)).filter(([a, b]) => !halfEdges.has(`${b},${a}`))
  .filter(([a, b]) => !(points[a].isLocked && points[b].isLocked) && !(points[a].p[0] === 0 && points[b].p[0] === 0));
if (open.length) throw new Error(`holes at ${open.map(([a, b]) => `${points[a].p} - ${points[b].p}`).join('; ')}`);

writeFileSync(`${dir}/humanoid-legs-swarmfront-boots.json`, `${JSON.stringify({ v: 1, of: 'humanoid-legs', points, triangles })}\n`);
console.log(points.length, triangles.length);
