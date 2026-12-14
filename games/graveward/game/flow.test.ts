import { describe, expect, it } from 'vitest';
import type { RunResult } from '../rules/types';
import { type EndInfo, Flow, type FlowSave } from './flow';
import { defaultSave, type SaveData } from './save';

type FakeScene = { name: string; seed?: number; classId?: string; info?: EndInfo };

function setup() {
  const stack: FakeScene[] = [];
  let data: SaveData = defaultSave();
  let flushes = 0;
  let latches = 0;
  const save: FlowSave = {
    get: () => data,
    update(fn) {
      data = fn(structuredClone(data)) ?? data;
      return true;
    },
    flush() {
      flushes++;
      return true;
    },
  };
  let nextSeed = 100;
  const flow = new Flow<FakeScene>(
    { clear: () => stack.splice(0), push: (s) => stack.push(s) },
    save,
    {
      title: () => ({ name: 'title' }),
      night: ({ seed, classId }) =>
        classId === 'warden' ? { name: 'night', seed } : { name: 'night', seed, classId },
      end: (info) => ({ name: 'end', info }),
    },
    { latch: () => latches++, newSeed: () => nextSeed++ },
  );
  return { flow, stack, data: () => data, flushes: () => flushes, latches: () => latches };
}

const result: RunResult = {
  won: true,
  time: 600,
  level: 24,
  kills: 900,
  build: {} as RunResult['build'],
  chainsSeen: ['a>b'],
  chainsFired: 12,
  dawnAt: 600,
};

describe('flow', () => {
  it('title → night → end → again → title, one scene on the stack each time', () => {
    const t = setup();
    t.flow.toTitle();
    expect(t.stack.map((s) => s.name)).toEqual(['title']);
    expect(t.flow.state).toBe('title');

    t.flow.begin(7);
    expect(t.stack).toEqual([{ name: 'night', seed: 7 }]);
    expect(t.flow.seed).toBe(7);

    t.flow.end(result);
    expect(t.stack.map((s) => s.name)).toEqual(['end']);
    expect(t.stack[0]?.info?.seed).toBe(7);
    expect(t.data().best).toMatchObject({ nights: 1, dawns: 1, longestTime: 600 });

    t.flow.again();
    expect(t.stack).toEqual([{ name: 'night', seed: 100 }]);

    t.flow.toTitle();
    expect(t.stack.map((s) => s.name)).toEqual(['title']);
  });

  it('latches held input and flushes the save on every change', () => {
    const t = setup();
    t.flow.toTitle();
    t.flow.begin();
    t.flow.end(result);
    expect(t.latches()).toBe(3);
    expect(t.flushes()).toBeGreaterThanOrEqual(3);
  });

  it('tells listeners which scene it opened', () => {
    const t = setup();
    const seen: string[] = [];
    t.flow.onChange((s) => seen.push(s));
    t.flow.toTitle();
    t.flow.begin();
    t.flow.end(result);
    expect(seen).toEqual(['title', 'night', 'end']);
  });

  it('remembers the class chosen and keeps it for the next night', () => {
    const t = setup();
    t.flow.toTitle();
    t.flow.beginAs('lamplighter', 3);
    expect(t.stack).toEqual([{ name: 'night', seed: 3, classId: 'lamplighter' }]);
    expect(t.data().settings.heroClass).toBe('lamplighter');
    t.flow.end(result);
    t.flow.again();
    expect(t.stack).toEqual([{ name: 'night', seed: 100, classId: 'lamplighter' }]);
    t.flow.beginAs('warden', 4);
    expect(t.stack).toEqual([{ name: 'night', seed: 4 }]);
  });
});
