#!/usr/bin/env node
// Fetches the shared measuring kit into src/measure/vendor/.
// Central repo somewhere else? Set MEASURE_HUB=/path/to/repo.
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hub = process.env.MEASURE_HUB ?? join(homedir(), 'MyBrew', 'general-projects-informations');
const { syncMeasure } = await import(pathToFileURL(join(hub, 'measure', 'sync.mjs')).href);
syncMeasure(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
