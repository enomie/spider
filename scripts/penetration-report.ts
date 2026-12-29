/**
 * Deepest penetration of every body in every state, in millimeters.
 * Run: node scripts/penetration-report.mjs [body id]
 */
import { measurePenetration, PENETRATION_BODIES, STATES } from '../src/core/penetration-bench';

const bodies = process.argv[2] ? [process.argv[2]] : PENETRATION_BODIES;
console.log(['body', ...STATES].join('\t'));
for (const id of bodies) {
  const row = [id];
  for (const state of STATES) {
    const { depth, part } = await measurePenetration(id, state);
    row.push(`${(depth * 1000).toFixed(0)} ${part}`);
  }
  console.log(row.join('\t'));
}
