// Bundles and runs the search in tune-turn-over.ts: node scripts/tune-turn-over.mjs <creature id> [generations]
import { execFileSync } from 'node:child_process';
import { rolldown } from 'rolldown';

const out = 'node_modules/.cache/tune-turn-over.mjs';
const bundle = await rolldown({ input: 'scripts/tune-turn-over.ts', platform: 'node' });
await bundle.write({ file: out, format: 'es', codeSplitting: false });
execFileSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: 'inherit' });
