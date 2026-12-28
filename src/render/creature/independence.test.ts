import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>('./**/*.ts', { query: '?raw', import: 'default', eager: true });
/** what another game copies along with the drawing */
const ALLOWED = /^(\.\/|\.\.\/\.\.\/(core|shared|plants)(\/|$)|three(\/|$))/;

describe('the creature drawing', () => {
  it('imports nothing from the demo: only itself, the creature core, the plant system, the shared data and three', () => {
    expect(Object.keys(sources)).toContain('./creature-visual.ts');
    const outside: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      if (file.endsWith('.test.ts')) continue;
      for (const match of source.matchAll(/(?:from|import)\s+'([^']+)'/g)) {
        if (!ALLOWED.test(match[1]!)) outside.push(`${file}: ${match[1]}`);
      }
    }
    expect(outside).toEqual([]);
  });
});
