#!/usr/bin/env node
// Builds the torso of the SwarmFront uniform from the base torso: jacket, chest plate, jetpack, forearm screens and
// gloves as one surface. It overwrites the variant, shapes made in the body editor included. Run from any folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../src/shared/skeleton/bodies', import.meta.url));
const old = JSON.parse(readFileSync(`${dir}/humanoid-torso.json`, 'utf8'));
const points = old.points.map((q) => ({ ...q, p: [...q.p] }));
const triangles = old.triangles.map(([a, b, c, color]) => {
  const isCollar = [a, b, c].some((i) => points[i].isLocked && points[i].p[1] > 1.45 && points[i].p[0] < 0.1);
  return [a, b, c, color === 'skin' ? 'black' : isCollar ? 'black' : 'charcoal'];
});

const round = (value) => Math.round(value * 1e4) / 1e4;
const isOnMiddle = (i) => points[i].p[0] === 0;

/**
 * Pulls a patch of the surface out: its points move, walls close the gap to where they were. Across the middle line
 * there is no wall, the mirrored half goes on there. Returns the walls, to pull something out of them again.
 */
function extrude(patch, move, color, wallColor) {
  const chosen = patch.map((i) => triangles[i]);
  const edges = chosen.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]]);
  const inside = new Set(edges.map(([a, b]) => `${a},${b}`));
  const rim = edges.filter(([a, b]) => !inside.has(`${b},${a}`) && !(isOnMiddle(a) && isOnMiddle(b)));
  const moved = new Map();
  for (const id of new Set(chosen.flatMap((t) => t.slice(0, 3)))) {
    const { p, w } = points[id];
    moved.set(id, points.push({ p: move(p).map(round), w }) - 1);
  }
  for (const i of patch) triangles[i] = [...triangles[i].slice(0, 3).map((id) => moved.get(id)), color];
  return rim.map(([a, b]) => {
    const first = triangles.push([a, b, moved.get(b), wallColor]) - 1;
    triangles.push([a, moved.get(b), moved.get(a), wallColor]);
    return [first, first + 1];
  });
}

// a flat plate on the chest, without straps
extrude([24, 25, 32, 33, 40, 41], ([x, y, z]) => [x, y, z + 0.014], 'gray', 'gray');

// the jetpack: a flat box out of the back, its sides straight up to a level top
const JETPACK_HALF = 0.095;
const JETPACK_TOP = 1.42;
// the back point under its upper corner comes in, so that the side does not fan out there
points[27].p[0] = 0.115;
const walls = extrude(
  [22, 23, 30, 31, 38, 39, 42, 43],
  ([x, y]) => [x === 0 ? 0 : JETPACK_HALF, y > 1.4 ? JETPACK_TOP : y, -0.165],
  'gray', 'black',
);

// a status light: a narrow strip that stands out of the upper part of the back
extrude([42, 43], ([x, y]) => [x === 0 ? 0 : 0.07, y > 1.4 ? 1.402 : 1.38, -0.175], 'statusLight', 'gray');

// its nozzles: the walls underneath are pulled down and narrowed
const height = (wall) => wall.flatMap((i) => triangles[i].slice(0, 3)).reduce((sum, id) => sum + points[id].p[1], 0) / 6;
const bottom = walls.reduce((low, wall) => (height(wall) < height(low) ? wall : low));
const under = bottom.flatMap((i) => triangles[i].slice(0, 3)).map((id) => points[id].p);
const middle = [0, 2].map((k) => (Math.min(...under.map((p) => p[k])) + Math.max(...under.map((p) => p[k]))) / 2);
extrude(bottom, ([x, y, z]) => [middle[0] + (x - middle[0]) * 0.6, y - 0.05, middle[1] + (z - middle[1]) * 0.6], 'black', 'charcoal');

// a device with a screen on each forearm, on the side of the back of the hand
extrude([181, 182, 183, 184], ([x, y, z]) => [x, y, z + 0.016], 'screen', 'black');

writeFileSync(`${dir}/humanoid-torso-swarmfront-jetpack.json`, `${JSON.stringify({ v: 1, of: 'humanoid-torso', points, triangles })}\n`);
console.log(points.length, triangles.length);
