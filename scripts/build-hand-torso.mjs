#!/usr/bin/env node
// Gives the base torso a hand with fingers in place of whatever hand it has (all of it that is skin). It overwrites the
// hands as shaped in the body editor. Run from the project root; then build-swarmfront-torso.mjs for the gloves.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runnerImport } from 'vite';

const load = async (file) => (await runnerImport(resolve(`src/${file}.ts`))).module;
const { bindHumanoid } = await load('app/body-library');
const { parseBodyFile, writeBodyFile } = await load('core/skeleton/body-file');
const { createHandNet } = await load('core/skeleton/hand-net');

const { segments, poses } = bindHumanoid();
const dir = 'src/shared/skeleton/bodies';
const base = parseBodyFile(readFileSync(`${dir}/humanoid-torso.json`, 'utf8'), segments, 'humanoid-torso');

// the mitten is all of the torso that is skin; its wrist ring is where it meets the sleeve
const sleeve = base.triangles.filter(([, , , color]) => color !== 'skin');
const mitten = base.triangles.filter(([, , , color]) => color === 'skin');
const sleevePlaces = new Set(sleeve.flatMap((t) => t.slice(0, 3)).map((i) => String(base.points[i].p)));
const wrist = [...new Set(mitten.flatMap((t) => t.slice(0, 3)))].filter((i) => sleevePlaces.has(String(base.points[i].p)));
if (wrist.length < 3) throw new Error('no wrist ring between sleeve and hand');

const hand = createHandNet(segments, poses, wrist.map((i) => base.points[i]), 'Left');

// the sleeve's points keep their order, so what other scripts find by number stays put; the hand follows them
const used = new Set(sleeve.flatMap((t) => t.slice(0, 3)));
const moved = new Map();
const points = [];
base.points.forEach((point, i) => {
  if (used.has(i)) moved.set(i, points.push(point) - 1);
});
const triangles = sleeve.map(([a, b, c, color]) => [moved.get(a), moved.get(b), moved.get(c), color]);
// the wrist ring of the old hand carries the new one
const handIndex = hand.points.map((point, i) => (i < wrist.length && moved.get(wrist[i])) || points.push(point) - 1);
triangles.push(...hand.triangles.map(([a, b, c]) => [handIndex[a], handIndex[b], handIndex[c], 'skin']));

writeFileSync(`${dir}/humanoid-torso.json`, `${writeBodyFile({ points, triangles }, segments, 'humanoid-torso')}\n`);
console.log(`hand: ${hand.triangles.length} triangles (mitten: ${mitten.length})`);
