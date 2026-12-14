/**
 * The flow's two modes: the practice yard keeps nothing; the daily night pays like a night and
 * keeps today's best and the streak. "Again" repeats the same kind of night.
 */
import { describe, expect, it } from 'vitest';
import { dailyFor } from '../rules/daily';
import type { RunOptions, RunResult, RunUnlocks, YardSetup } from '../rules/types';
import { type EndInfo, Flow, type FlowSave } from './flow';
import { defaultSave, type SaveData } from './save';

type FakeScene = {
  name: string;
  seed?: number;
  unlocks?: RunUnlocks;
  run?: Partial<RunOptions>;
  info?: EndInfo;
};

function setup() {
  const stack: FakeScene[] = [];
  let data: SaveData = defaultSave();
  data.ossuary.remembrance = 5;
  data.ossuary.startSkill = 'vigil-candles';
  const save: FlowSave = {
    get: () => data,
    update(fn) {
      data = fn(structuredClone(data)) ?? data;
      return true;
    },
    flush: () => true,
  };
  let nextSeed = 100;
  const flow = new Flow<FakeScene>(
    { clear: () => stack.splice(0), push: (s) => stack.push(s) },
    save,
    {
      title: () => ({ name: 'title' }),
      night: ({ seed, unlocks, run }) => {
        const s: FakeScene = { name: 'night', seed, unlocks };
        if (run) s.run = run;
        return s;
      },
      end: (info) => ({ name: 'end', info }),
      codex: () => ({ name: 'codex' }),
    },
    { latch: () => {}, newSeed: () => nextSeed++ },
  );
  return { flow, stack, data: () => data };
}

const night = (over: Partial<RunResult> = {}): RunResult => ({
  won: false,
  time: 240,
  level: 11,
  kills: 400,
  build: {} as RunResult['build'],
  chainsSeen: ['a>b'],
  chainsFired: 12,
  dawnAt: 600,
  elitesSlain: 1,
  ...over,
});

const yard: YardSetup = {
  build: {
    skills: [{ id: 'passing-bell', rank: 3, oath: null, endless: 0 }],
    keepsakes: [],
    gear: {},
    rites: [],
  },
  startAt: 480,
  cantDie: true,
  cards: false,
};

describe('flow: the practice yard', () => {
  it('sends the yard to the night, keeps nothing, and "again" opens the same yard', () => {
    const t = setup();
    t.flow.toTitle();
    const before = structuredClone(t.data());
    t.flow.practice(yard);
    expect(t.flow.mode).toBe('practice');
    expect(t.stack[0]).toMatchObject({
      name: 'night',
      unlocks: {},
      run: { mode: 'practice', yard },
    });
    t.flow.end(night());
    expect(t.data()).toEqual(before);
    const info = t.stack[0]!.info!;
    expect(info.mode).toBe('practice');
    expect(info.remembrance.earned).toBe(0);
    expect(info.newBests).toEqual([]);
    expect(info.codexNew).toBe(0);
    t.flow.again();
    expect(t.stack[0]?.run).toEqual({ mode: 'practice', yard });
    // A plain night afterwards is plain again.
    t.flow.begin();
    expect(t.stack[0]?.run).toBeUndefined();
    expect(t.flow.mode).toBe('night');
  });
});

describe('flow: the daily night', () => {
  it("plays today's seed, skill and rule, pays remembrance, and keeps today's best", () => {
    const t = setup();
    const d = dailyFor('2026-12-14');
    t.flow.daily('2026-12-14');
    expect(t.stack[0]).toMatchObject({
      name: 'night',
      seed: d.seed,
      unlocks: { startSkill: d.skill },
      run: { mode: 'daily', rule: d.rule },
    });
    t.flow.end(night());
    let info = t.stack[0]!.info!;
    expect(info.mode).toBe('daily');
    expect(info.remembrance.earned).toBeGreaterThan(0);
    expect(info.daily).toMatchObject({ date: '2026-12-14', first: true, beaten: false, streak: 1 });
    expect(t.data().daily.days['2026-12-14']?.time).toBe(240);
    expect(t.data().best.nights).toBe(1);

    t.flow.again();
    expect(t.stack[0]?.seed).toBe(d.seed);
    t.flow.end(night({ time: 300 }));
    info = t.stack[0]!.info!;
    expect(info.daily).toMatchObject({ first: false, beaten: true, best: { time: 300 } });

    t.flow.daily('2026-12-15');
    t.flow.end(night({ time: 10 }));
    expect(t.stack[0]!.info!.daily?.streak).toBe(2);
  });
});
