/**
 * Deepest penetration of every body in every state, in millimeters.
 * Run: node scripts/penetration-report.mjs [body id]
 */
import { measurePenetration, PENETRATION_BODIES, STATES } from '../src/core/penetration-bench';
import { PRESETS } from '../src/shared/presets';

const bodies = process.argv[2] ? [process.argv[2]] : PENETRATION_BODIES;
console.log(['body', ...STATES].join('\t'));
const row = async (id: string, name: string, edit?: Parameters<typeof measurePenetration>[2]) => {
  const cells = [name];
  for (const state of STATES) {
    const { depth, part } = await measurePenetration(id, state, edit);
    cells.push(`${(depth * 1000).toFixed(0)} ${part}`);
  }
  console.log(cells.join('\t'));
};
for (const id of bodies) {
  // one with the resolver is also shown without it
  if (PRESETS.find((d) => d.id === id)?.isSolid) await row(id, `${id} unresolved`, (d) => ({ ...d, isSolid: false }));
  await row(id, id);
}
