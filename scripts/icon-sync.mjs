#!/usr/bin/env node
// Copies icons that are new in this project (src/icons) into the central icon set.
// Never overwrites: a name that exists centrally with another drawing is reported.
// Usage (from project root): node scripts/icon-sync.mjs
// Central repo somewhere else? Set ICON_HUB=/path/to/repo

import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hub = process.env.ICON_HUB ?? join(homedir(), 'MyBrew', 'general-projects-informations');
const from = join(root, 'src', 'icons');
const to = join(hub, 'icons');

for (const dir of [from, to]) {
  if (!existsSync(dir)) {
    console.error(`Folder not found: ${dir}`);
    process.exit(1);
  }
}

const drawing = (file) => readFileSync(file, 'utf8').replace(/>\s+</g, '><').trim();
const added = [];
const conflicts = [];

for (const name of readdirSync(from).filter((f) => f.endsWith('.svg'))) {
  const source = join(from, name);
  const target = join(to, name);
  if (!existsSync(target)) {
    copyFileSync(source, target);
    added.push(name);
  } else if (drawing(source) !== drawing(target)) {
    conflicts.push(name);
  }
}

if (added.length) execFileSync(process.execPath, [join(hub, 'scripts', 'icon-overview.mjs')], { stdio: 'inherit' });

console.log(added.length ? `Added to central set (not committed): ${added.join(', ')}` : 'No new icons.');
if (conflicts.length) {
  console.log(`Conflicts, same name but different drawing (nothing overwritten): ${conflicts.join(', ')}`);
  process.exitCode = 1;
}
