import { describe, expect, it } from 'vitest';
import { checkFiles, ENGINE } from './check-boundaries.mjs';

// Bad examples are built from pieces so this file passes the check itself.
const eng = ENGINE;
const entry = new Set([eng, `${eng}/core`, `${eng}/audio`]);
const g = 'games/graveward';
const run = (files: Record<string, string>) =>
  checkFiles(
    Object.entries(files).map(([rel, text]) => ({ rel, text })),
    entry,
  );
const rnd = ['Math', 'random'].join('.');
const ls = ['local', 'Storage'].join('');

describe('check-boundaries', () => {
  it('passes a clean tree', () => {
    expect(
      run({
        [`${g}/rules/combat.ts`]: `import { Rng } from './rng';\nexport const x = 1;`,
        [`${g}/rules/rng.ts`]: 'export class Rng {}',
        [`${g}/rules/types.ts`]: 'export type Id = string;',
        [`${g}/content/foes.ts`]: `import type { Id } from '../rules/types';`,
        [`${g}/content/lines/index.ts`]: `import { L } from '../../ui/lines';`,
        [`${g}/ui/lines.ts`]: 'export const L = 1;',
        [`${g}/scenes/a.ts`]: `import { SceneStack } from '${eng}/core';\nimport '../rules/combat';`,
      }),
    ).toEqual([]);
  });

  it('flags a deep or unknown engine import anywhere', () => {
    const p = run({ [`${g}/scenes/a.ts`]: `import x from '${eng}/dist/core/scene.js';` });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('not a public entry point');
  });

  it('flags rules importing the engine directly and transitively', () => {
    const p = run({
      [`${g}/rules/a.ts`]: `import { b } from './b';`,
      [`${g}/rules/b.ts`]: `import { c } from '../content/c';\nexport const b = 1;`,
      [`${g}/content/c.ts`]: `import { AudioEngine } from '${eng}/audio';`,
    });
    expect(
      p.some((s) => s.startsWith(`${g}/rules/a.ts:1`) && s.includes('reaches the engine')),
    ).toBe(true);
    expect(p.some((s) => s.includes('content/ must not import the engine'))).toBe(true);
    expect(run({ [`${g}/rules/a.ts`]: `import { x } from '${eng}/core';` })[0]).toContain(
      'rules/ must not import the engine',
    );
  });

  it('flags rules importing presentation layers', () => {
    for (const area of ['art', 'scenes', 'ui', 'game', 'audio']) {
      const p = run({
        [`${g}/rules/a.ts`]: `import { x } from '../${area}/x';`,
        [`${g}/${area}/x.ts`]: 'export const x = 1;',
      });
      expect(p, area).toHaveLength(1);
      expect(p[0]).toContain(`rules/ must not import ${area}/`);
    }
  });

  it('flags the wall clock, unseeded randomness and browser globals in rules', () => {
    const p = run({
      [`${g}/rules/a.ts`]: [
        `const r = ${rnd}();`,
        'const t = Date.now();',
        'const w = window.innerWidth;',
        `// ${rnd}() in a comment is fine`,
      ].join('\n'),
    });
    expect(p.map((s) => s.split('  ')[0])).toEqual([
      `${g}/rules/a.ts:1`,
      `${g}/rules/a.ts:2`,
      `${g}/rules/a.ts:3`,
    ]);
    // Tests and the command-line reports may read the clock.
    expect(run({ [`${g}/rules/a.test.ts`]: 'Date.now();' })).toEqual([]);
    expect(run({ [`${g}/rules/campaign-print.ts`]: 'Date.now();' })).toEqual([]);
  });

  it('holds content to data: only content/ and rules/types', () => {
    const p = run({
      [`${g}/content/a.ts`]: `import { x } from '../scenes/x';\nimport { y } from '../rules/combat';`,
      [`${g}/scenes/x.ts`]: 'export const x = 1;',
      [`${g}/rules/combat.ts`]: 'export const y = 1;',
    });
    expect(p).toHaveLength(2);
    expect(p.every((s) => s.includes('content/ imports only'))).toBe(true);
    expect(
      run({
        [`${g}/content/other.ts`]: `import { L } from '../ui/lines';`,
        [`${g}/ui/lines.ts`]: 'export const L = 1;',
      }),
    ).toHaveLength(1);
  });

  it('keeps raw storage out of game code', () => {
    const p = run({ [`${g}/ui/a.ts`]: `${ls}.setItem('k', 'v');` });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('save store');
    expect(run({ [`${g}/ui/a.test.ts`]: `${ls}.clear();` })).toEqual([]);
  });

  it('keeps the network to the stormwatch folder and the engine client', () => {
    const net = new Set([...entry, `${eng}/stormwatch`, `${eng}/events`]);
    const check = (files: Record<string, string>) =>
      checkFiles(
        Object.entries(files).map(([rel, text]) => ({ rel, text })),
        net,
      );
    // The engine's network entries: stormwatch/ only.
    expect(
      check({
        [`${g}/stormwatch/real.ts`]: `import { a } from '${eng}/stormwatch';\nimport { b } from '${eng}/events';`,
      }),
    ).toEqual([]);
    const p = check({
      [`${g}/scenes/a.ts`]: `import { a } from '${eng}/stormwatch';`,
      [`${g}/game/b.ts`]: `import { b } from '${eng}/events';`,
    });
    expect(p).toHaveLength(2);
    expect(p.every((s) => s.includes('stormwatch/ only'))).toBe(true);
    // No connection by hand, anywhere in the game, the stormwatch folder included.
    const call = ['fe', 'tch'].join('');
    const socket = ['Web', 'Socket'].join('');
    const beacon = ['send', 'Beacon'].join('');
    const q = check({
      [`${g}/ui/a.ts`]: `void ${call}('/x');`,
      [`${g}/stormwatch/c.ts`]: `new ${socket}('wss://x');`,
      [`${g}/game/d.ts`]: `navigator.${beacon}('/x');`,
      [`${g}/ui/a.test.ts`]: `void ${call}('/x');`,
    });
    expect(q).toHaveLength(3);
    expect(q.every((s) => s.includes('no runtime network calls'))).toBe(true);
    // Rules never know Stormwatch exists.
    const r = check({
      [`${g}/rules/a.ts`]: `import { x } from '../stormwatch/config';`,
      [`${g}/stormwatch/config.ts`]: 'export const x = null;',
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('rules/ must not import stormwatch/');
  });
});
