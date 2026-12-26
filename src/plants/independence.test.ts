import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>('./**/*.ts', { query: '?raw', import: 'default', eager: true });

describe('the plant system', () => {
  it('imports nothing from outside its folder except three', () => {
    const outside: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      if (file.endsWith('.test.ts')) continue;
      const depth = file.split('/').length - 2;
      for (const match of source.matchAll(/(?:from|import)\s+'([^']+)'/g)) {
        const path = match[1]!;
        const climbs = path.split('/').filter((part) => part === '..').length;
        const isInside = path.startsWith('.') && climbs <= depth;
        if (!isInside && path !== 'three' && !path.startsWith('three/')) outside.push(`${file}: ${path}`);
      }
    }
    expect(outside).toEqual([]);
  });
});
