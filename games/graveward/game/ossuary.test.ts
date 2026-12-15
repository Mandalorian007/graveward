/**
 * The Ossuary through the save and the flow: an old save loads with an empty Ossuary and its
 * bests intact, a finished night pays into the save, and the next night is sent what is held.
 */
import { MemoryStorage } from '@thunderclap-engine/engine/save';
import { describe, expect, it } from 'vitest';
import { EARN } from '../content/ossuary';
import { buy, emptyOssuary } from '../rules/ossuary';
import type { RunResult, RunUnlocks } from '../rules/types';
import { type EndInfo, Flow, type FlowSave } from './flow';
import { createGwSave, defaultSave, repairSave, SAVE_GAME_ID, type SaveData } from './save';

const result = (over: Partial<RunResult> = {}): RunResult => ({
  won: false,
  time: 300,
  level: 8,
  kills: 120,
  build: {} as RunResult['build'],
  chainsSeen: [],
  chainsFired: 0,
  dawnAt: 600,
  elitesSlain: 2,
  ...over,
});

describe('the save keeps the Ossuary', () => {
  it('a new save has an empty one', () => {
    expect(defaultSave().ossuary).toEqual(emptyOssuary());
  });

  it('a save from before the Ossuary loads with an empty one and keeps its bests', () => {
    const old = {
      settings: { shake: 0.5, damageNumbers: false, reducedFlashes: true, adaptive: true },
      best: {
        longestTime: 512,
        highestLevel: 19,
        mostKills: 2400,
        nights: 7,
        dawns: 1,
        chainsSeen: ['a>b'],
      },
    };
    const r = repairSave(old);
    expect(r.best).toEqual(old.best);
    expect(r.settings).toEqual({ ...old.settings, heroClass: 'warden' });
    expect(r.ossuary).toEqual(emptyOssuary());
  });

  it('an old save in storage is repaired on load and written back with the Ossuary', () => {
    const storage = new MemoryStorage();
    const first = createGwSave({ storage, autoFlush: false });
    // Write a save the way the last version did: no `ossuary` at all.
    first.update((d) => {
      d.best.nights = 4;
      d.best.longestTime = 333;
      delete (d as Partial<SaveData>).ossuary;
      return d;
    });
    first.flush();
    const again = createGwSave({ storage, autoFlush: false });
    expect(again.get().best).toMatchObject({ nights: 4, longestTime: 333 });
    expect(again.get().ossuary).toEqual(emptyOssuary());
    expect(SAVE_GAME_ID).toBe('graveward');
  });

  it('what was bought survives a reload', () => {
    const storage = new MemoryStorage();
    const first = createGwSave({ storage, autoFlush: false });
    first.update((d) => {
      d.ossuary = buy({ ...d.ossuary, remembrance: 50, earned: 50 }, 'iron-hand');
      d.ossuary.startSkill = 'coffin-nails';
      return d;
    });
    first.flush();
    const again = createGwSave({ storage, autoFlush: false });
    expect(again.get().ossuary).toMatchObject({
      remembrance: 30,
      owned: ['iron-hand'],
      startSkill: 'coffin-nails',
    });
  });
});

type FakeScene = { name: string; unlocks?: RunUnlocks; info?: EndInfo };

function setup(start: SaveData = defaultSave()) {
  const stack: FakeScene[] = [];
  let data = start;
  const save: FlowSave = {
    get: () => data,
    update(fn) {
      data = fn(structuredClone(data)) ?? data;
      return true;
    },
    flush: () => true,
  };
  const flow = new Flow<FakeScene>(
    { clear: () => stack.splice(0), push: (s) => stack.push(s) },
    save,
    {
      title: () => ({ name: 'title' }),
      night: ({ unlocks }) => ({ name: 'night', unlocks }),
      end: (info) => ({ name: 'end', info }),
      codex: () => ({ name: 'codex' }),
    },
    { latch: () => {}, newSeed: () => 1 },
  );
  return { flow, stack, data: () => data };
}

describe('the flow pays the night and sends what is held', () => {
  it('a first night is sent nothing', () => {
    const t = setup();
    t.flow.begin(3);
    expect(t.stack[0]?.unlocks).toEqual({});
  });

  it('a lost night still pays, and the end screen is told how much', () => {
    const t = setup();
    t.flow.begin(3);
    t.flow.end(result());
    const paid = 15 + 2 * EARN.elite;
    expect(t.data().ossuary).toMatchObject({ remembrance: paid, nights: 1, lastLost: true });
    expect(t.stack[0]?.info?.remembrance).toMatchObject({ earned: paid, total: paid });
    t.flow.end(result({ won: true, time: 620, bossSlain: true }));
    expect(t.data().ossuary.remembrance).toBe(paid + 30 + 2 * EARN.elite + EARN.boss + EARN.dawn);
    expect(t.data().ossuary.lastLost).toBe(false);
  });

  it('the next night is sent what the Ossuary holds', () => {
    const start = defaultSave();
    start.ossuary = {
      ...emptyOssuary(),
      owned: ['iron-hand', 'reroll-1', 'ember'],
      startSkill: 'hearse-wheel',
      lastLost: true,
    };
    const t = setup(start);
    t.flow.begin(3);
    expect(t.stack[0]?.unlocks).toEqual({ rerolls: 1, headStart: 1, startSkill: 'hearse-wheel' });
    // Winning puts the Ember out.
    t.flow.end(result({ won: true, time: 600 }));
    t.flow.again();
    expect(t.stack[0]?.unlocks).toEqual({ rerolls: 1, startSkill: 'hearse-wheel' });
  });
});
