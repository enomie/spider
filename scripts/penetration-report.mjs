// Bundles and runs the report in penetration-report.ts: node scripts/penetration-report.mjs [body id]
import { execFileSync } from 'node:child_process';
import { rolldown } from 'rolldown';

const out = 'node_modules/.cache/penetration-report.mjs';
const bundle = await rolldown({ input: 'scripts/penetration-report.ts', platform: 'node' });
await bundle.write({ file: out, format: 'es', codeSplitting: false });
execFileSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: 'inherit' });
