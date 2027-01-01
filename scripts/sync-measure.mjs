#!/usr/bin/env node
// Fetches the shared measuring kit into src/measure/vendor/.
// The kit is the measure module of ENGINE2027; somewhere else? Set MEASURE_HUB=/path/to/repo.
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hub = process.env.MEASURE_HUB ?? join(homedir(), 'MyBrew', 'ENGINE2027');
const { syncMeasure } = await import(pathToFileURL(join(hub, 'modules', 'measure', 'sync.mjs')).href);
syncMeasure(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
