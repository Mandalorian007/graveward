import { createSaveStore, MemoryStorage } from '@thunderclap-engine/engine/save';
import { describe, expect, it } from 'vitest';
import { CHAIN_IDS, SKILLS } from '../content/skills';
import { emptyOssuary } from '../rules/ossuary';
import type { BuildState, NightCodex, RunResult } from '../rules/types';
import { ENEMY_KINDS } from '../rules/types';
import { cardKey, codexFromV1, defaultCodex, recordCodex, repairCodex } from './codex-save';
import { seededSave } from './codex-seed';
import { createGwSave, repairSave, SAVE_GAME_ID, SAVE_SLOT, SAVE_VERSION } from './save';

const build = (over: Partial<BuildState> = {}): BuildState => ({
  classId: 'warden',
  skills: [
    { id: 'gravediggers-arc', rank: 4, oath: null, endless: 0 },
    { id: 'vigil-candles', rank: 6, oath: 'awakened', endless: 0 },
  ],
  keepsakes: [{ id: 'tallow', rank: 2 }],
  gear: { boots: 'restless-boots' },
  rites: ['salt'],
  rerolls: 0,
  banishes: 0,
  banished: [],
  ...over,
});

const night = (over: Partial<NightCodex> = {}): NightCodex => ({
  met: ['shambler', 'wraith'],
  slain: { shambler: 90, wraith: 10 },
  cards: ['skill:coffin-nails', 'keep:whetstone', 'rank:gravediggers-arc:2', 'keep-rank:tallow:2'],
  gear: ['grave-shroud'],
  rites: ['salt', 'open-gate', 'mourning'],
  unions: [],
  chains: { 'a-light-for-the-dead': 30 },
  ...over,
});

const result = (over: Partial<RunResult> = {}): RunResult => ({
  won: false,
  time: 300,
  level: 8,
  kills: 100,
  build: build(),
  chainsSeen: ['a-light-for-the-dead'],
  chainsFired: 30,
  dawnAt: 600,
  codex: night(),
  ...over,
});

describe('the codex in the save', () => {
  it('records a first night: the dead, what was shown, the build, the chains', () => {
    const r = recordCodex(
      defaultCodex(),
      result({ death: { by: 'wraith', attack: 'touch', text: "A Wraith's touch" } }),
      1,
    );
    const c = r.codex;
    expect(c.dead.shambler).toEqual({ met: 1, slain: 90, killedYou: 0 });
    expect(c.dead.wraith).toEqual({ met: 1, slain: 10, killedYou: 1 });
    expect(c.dead.brute).toBeUndefined();
    expect(c.skills['gravediggers-arc']).toEqual({ nights: 1, bestRank: 4, dawns: 0 });
    expect(c.skills['vigil-candles']).toEqual({ nights: 1, bestRank: 6, dawns: 0 });
    expect(c.seen).toEqual(
      [
        'awakened:vigil-candles',
        'chain:a-light-for-the-dead',
        'gear:grave-shroud',
        'gear:restless-boots',
        'keepsake:tallow',
        'keepsake:whetstone',
        'rite:mourning',
        'rite:open-gate',
        'rite:salt',
      ].sort(),
    );
    expect(c.chains).toEqual({ 'a-light-for-the-dead': 30 });
    expect(c.totalSlain).toBe(100);
    expect(c.mostChains).toBe(30);
    // New: two of the dead and nine things seen.
    expect(r.fresh).toHaveLength(11);
    expect(r.fresh).toContain('dead:wraith');
    expect(c.fresh).toEqual(r.fresh);
  });

  it('adds later nights up, and only what is new is fresh', () => {
    const a = recordCodex(defaultCodex(), result(), 1).codex;
    const b = recordCodex(
      a,
      result({
        won: true,
        kills: 40,
        chainsFired: 12,
        chainsSeen: ['a-light-for-the-dead', 'carrion-call'],
        codex: night({
          met: ['shambler', 'brute'],
          slain: { shambler: 38, brute: 2 },
          cards: ['oath:gravediggers-arc:awakened'],
          gear: [],
          unions: ['funeral-march'],
          chains: { 'a-light-for-the-dead': 8, 'carrion-call': 4 },
        }),
      }),
      2,
    );
    expect(b.fresh).toEqual(
      [
        'dead:brute',
        'awakened:gravediggers-arc',
        'union:funeral-march',
        'chain:carrion-call',
      ].sort(),
    );
    const c = b.codex;
    expect(c.dead.shambler).toEqual({ met: 1, slain: 128, killedYou: 0 });
    expect(c.dead.brute).toEqual({ met: 2, slain: 2, killedYou: 0 });
    expect(c.skills['gravediggers-arc']).toEqual({ nights: 2, bestRank: 4, dawns: 1 });
    expect(c.chains).toEqual({ 'a-light-for-the-dead': 38, 'carrion-call': 4 });
    expect(c.totalSlain).toBe(140);
    expect(c.mostChains).toBe(30);
    // The first codex was not changed in place.
    expect(a.dead.shambler?.slain).toBe(90);
    expect(a.fresh).not.toEqual(c.fresh);
  });

  it('records a night with no codex block (given up outside the rules) from what it has', () => {
    const r = recordCodex(
      defaultCodex(),
      result({
        codex: undefined,
        build: build({
          skills: [{ id: 'ossuary-choir', rank: 1, oath: null, endless: 0 }],
        }),
      }),
      3,
    );
    expect(r.codex.dead).toEqual({});
    expect(r.codex.seen).toContain('vow:ossuary-choir');
    expect(r.codex.chains).toEqual({ 'a-light-for-the-dead': 1 });
    expect(r.codex.totalSlain).toBe(100);
  });

  it('reads card ids', () => {
    expect(cardKey('keep:tallow')).toBe('keepsake:tallow');
    expect(cardKey('keep-rank:tallow:3')).toBe('keepsake:tallow');
    expect(cardKey('oath:hearse-wheel:awakened')).toBe('awakened:hearse-wheel');
    expect(cardKey('oath:hearse-wheel:oath')).toBeNull();
    expect(cardKey('skill:ossuary-choir')).toBe('vow:ossuary-choir');
    expect(cardKey('skill:hearse-wheel')).toBeNull();
    expect(cardKey('endless:hearse-wheel')).toBeNull();
    expect(cardKey('junk')).toBeNull();
  });

  it('repairs anything into a valid codex, keeping the good fields', () => {
    expect(repairCodex(null)).toEqual(defaultCodex());
    expect(repairCodex([1, 2])).toEqual(defaultCodex());
    const c = repairCodex({
      dead: { shambler: { met: 0, slain: 12.7, killedYou: -1 }, dragon: { met: 1 }, wraith: 4 },
      skills: { 'hearse-wheel': { nights: 2, bestRank: 'six' }, 'fence-line': { nights: 1 } },
      seen: ['b', 'a', 'a', 7, ''],
      chains: { x: 3, y: 'no', z: 0 },
      totalSlain: Number.NaN,
      mostChains: 9,
      fresh: 'no',
    });
    expect(c.dead).toEqual({ shambler: { met: 1, slain: 12, killedYou: 0 } });
    expect(c.skills).toEqual({
      'fence-line': { nights: 1, bestRank: 0, dawns: 0 },
      'hearse-wheel': { nights: 2, bestRank: 0, dawns: 0 },
    });
    expect(c.seen).toEqual(['a', 'b']);
    expect(c.chains).toEqual({ x: 3 });
    expect(c.totalSlain).toBe(0);
    expect(c.mostChains).toBe(9);
    expect(c.fresh).toEqual([]);
    expect(repairCodex(c)).toEqual(c);
  });

  it('gives a save with no codex an empty one', () => {
    expect(repairSave({ best: { nights: 2 } }).codex).toEqual(defaultCodex());
  });

  it('loads a version-1 save: settings and bests kept, the codex started from its chains', () => {
    const storage = new MemoryStorage();
    const v1 = {
      settings: { shake: 0.25, damageNumbers: false, reducedFlashes: true },
      best: {
        longestTime: 512,
        highestLevel: 17,
        mostKills: 480,
        nights: 6,
        dawns: 1,
        chainsSeen: ['carrion-call', 'the-graves-hold'],
      },
    };
    const old = createSaveStore<typeof v1>({
      game: SAVE_GAME_ID,
      slot: SAVE_SLOT,
      version: 1,
      defaults: () => v1,
      schema: (v: unknown): v is typeof v1 => typeof v === 'object' && v !== null,
      storage,
      autoFlush: false,
      debounceMs: 0,
    });
    old.set(v1);
    old.flush();

    expect(SAVE_VERSION).toBeGreaterThanOrEqual(2);
    const now = createGwSave({ storage, autoFlush: false, debounceMs: 0 }).get();
    // An older save without the detail switch gets its default; the rest is kept as written.
    expect(now.settings).toEqual({ ...v1.settings, adaptive: true, heroClass: 'warden' });
    expect(now.best).toEqual(v1.best);
    // A save from before the Ossuary starts with an empty one.
    expect(now.ossuary).toEqual(emptyOssuary());
    expect(now.codex.seen).toEqual(['chain:carrion-call', 'chain:the-graves-hold']);
    expect(now.codex.chains).toEqual({ 'carrion-call': 1, 'the-graves-hold': 1 });
    expect(now.codex.totalSlain).toBe(480);
    expect(now.codex.dead).toEqual({});

    // And it stays loaded at the current version from then on.
    const again = createGwSave({ storage, autoFlush: false, debounceMs: 0 }).get();
    expect(again).toEqual(now);
  });

  it('loads a version-1 save that has an Ossuary: remembrance and niches survive with the codex', () => {
    const storage = new MemoryStorage();
    const ossuary = {
      remembrance: 37,
      earned: 120,
      nights: 4,
      owned: ['iron-hand'],
      startSkill: null,
      startKeepsake: null,
      lastLost: true,
    };
    const v1 = {
      settings: { shake: 1, damageNumbers: true, reducedFlashes: false, adaptive: false },
      best: {
        longestTime: 300,
        highestLevel: 9,
        mostKills: 200,
        nights: 4,
        dawns: 0,
        chainsSeen: ['carrion-call'],
      },
      ossuary,
    };
    const old = createSaveStore<typeof v1>({
      game: SAVE_GAME_ID,
      slot: SAVE_SLOT,
      version: 1,
      defaults: () => v1,
      schema: (v: unknown): v is typeof v1 => typeof v === 'object' && v !== null,
      storage,
      autoFlush: false,
      debounceMs: 0,
    });
    old.set(v1);
    old.flush();

    const store = createGwSave({ storage, autoFlush: false, debounceMs: 0 });
    const now = store.get();
    expect(now.settings).toEqual({ ...v1.settings, heroClass: 'warden' });
    expect(now.best).toEqual(v1.best);
    expect(now.ossuary).toEqual(ossuary);
    expect(now.codex.seen).toEqual(['chain:carrion-call']);

    // Both halves are written back and read again as version 2.
    store.update((d) => {
      d.ossuary.remembrance = 50;
      d.codex = recordCodex(d.codex, result(), d.best.nights + 1).codex;
      return d;
    });
    store.flush();
    const again = createGwSave({ storage, autoFlush: false, debounceMs: 0 }).get();
    expect(again.ossuary.remembrance).toBe(50);
    expect(again.ossuary.owned).toEqual(['iron-hand']);
    expect(again.codex.dead.shambler?.slain).toBe(90);
  });

  it('starts a codex from version-1 bests, whatever they hold', () => {
    expect(codexFromV1(undefined)).toEqual(defaultCodex());
    expect(codexFromV1({ chainsSeen: 'x', mostKills: -4 })).toEqual(defaultCodex());
  });

  it('seeds a save with a history that survives repair unchanged', () => {
    for (const kind of ['some', 'all'] as const) {
      const s = seededSave(kind);
      expect(repairSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
    }
    const all = seededSave('all').codex;
    for (const k of ENEMY_KINDS) expect(all.dead[k]).toBeDefined();
    for (const id of CHAIN_IDS) expect(all.seen).toContain(`chain:${id}`);
    for (const id of Object.keys(SKILLS)) expect(all.skills[id as never]).toBeDefined();
    const some = seededSave('some').codex;
    expect(some.dead['bell-eater']).toBeUndefined();
    expect(some.seen.length).toBeLessThan(all.seen.length);
  });
});
