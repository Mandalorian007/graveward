import { MemoryStorage } from '@thunderclap-engine/engine/save';
import { describe, expect, it } from 'vitest';
import type { RunResult } from '../rules/types';
import {
  createGwSave,
  defaultBest,
  defaultSave,
  recordNight,
  repairSave,
  SAVE_GAME_ID,
} from './save';

const result = (over: Partial<RunResult> = {}): RunResult => ({
  won: false,
  time: 300,
  level: 8,
  kills: 120,
  build: {} as RunResult['build'],
  chainsSeen: ['grave>candle'],
  chainsFired: 40,
  dawnAt: 600,
  ...over,
});

describe('save', () => {
  it('repairs anything into a valid save, keeping the good fields', () => {
    expect(repairSave(null)).toEqual(defaultSave());
    expect(repairSave('junk')).toEqual(defaultSave());
    const r = repairSave({
      settings: { screenShake: false, damageNumbers: 'yes' },
      best: { longestTime: 61, highestLevel: -3, chainsSeen: ['b', 'a', 'a', 4] },
    });
    expect(r.settings).toEqual({
      shake: 0,
      damageNumbers: true,
      reducedFlashes: false,
      adaptive: true,
    });
    expect(r.best.longestTime).toBe(61);
    expect(r.best.highestLevel).toBe(0);
    expect(r.best.chainsSeen).toEqual(['a', 'b']);
  });

  it('records a night: bests only go up, chains accumulate, a first night beats nothing', () => {
    const first = recordNight(defaultBest(), result());
    expect(first.newBests).toEqual([]);
    expect(first.best).toMatchObject({ longestTime: 300, highestLevel: 8, nights: 1, dawns: 0 });
    const second = recordNight(
      first.best,
      result({ won: true, time: 600, level: 6, kills: 200, chainsSeen: ['pinned>wheel'] }),
    );
    expect(second.newBests).toEqual(['time', 'kills']);
    expect(second.best).toMatchObject({
      longestTime: 600,
      highestLevel: 8,
      mostKills: 200,
      nights: 2,
      dawns: 1,
      chainsSeen: ['grave>candle', 'pinned>wheel'],
    });
  });

  it('round-trips settings through the engine store', () => {
    const storage = new MemoryStorage();
    const a = createGwSave({ storage, autoFlush: false, debounceMs: 0 });
    a.update((d) => {
      d.settings.shake = 0.5;
      return d;
    });
    a.flush();
    const b = createGwSave({ storage, autoFlush: false, debounceMs: 0 });
    expect(b.get().settings.shake).toBe(0.5);
    expect(SAVE_GAME_ID).toBe('graveward');
  });
});
