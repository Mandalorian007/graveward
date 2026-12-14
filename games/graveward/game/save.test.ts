import { createSaveStore, MemoryStorage } from '@thunderclap-engine/engine/save';
import { describe, expect, it } from 'vitest';
import { addDays } from '../rules/daily';
import type { RunResult } from '../rules/types';
import {
  createGwSave,
  DAILY_KEEP,
  dailyStreak,
  defaultBest,
  defaultDaily,
  defaultSave,
  MIGRATIONS,
  recordDaily,
  recordNight,
  repairDaily,
  repairSave,
  SAVE_GAME_ID,
  SAVE_SLOT,
  SAVE_VERSION,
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

describe('the daily night record (version 3)', () => {
  const night = (over: Partial<RunResult> = {}) => result({ time: 200, kills: 90, ...over });

  it('loads a version-2 save with everything kept and an empty daily record', () => {
    const storage = new MemoryStorage();
    const v2 = {
      settings: { shake: 0.5, damageNumbers: false, reducedFlashes: true, adaptive: true },
      best: {
        longestTime: 410,
        highestLevel: 14,
        mostKills: 900,
        nights: 12,
        dawns: 0,
        chainsSeen: ['carrion-call'],
      },
      ossuary: repairSave({}).ossuary,
      codex: repairSave({}).codex,
    };
    const old = createSaveStore<typeof v2>({
      game: SAVE_GAME_ID,
      slot: SAVE_SLOT,
      version: 2,
      migrations: { 1: (d) => d },
      defaults: () => v2,
      schema: (v: unknown): v is typeof v2 => typeof v === 'object' && v !== null,
      storage,
      autoFlush: false,
      debounceMs: 0,
    });
    old.set(v2);
    old.flush();

    expect(SAVE_VERSION).toBe(3);
    const now = createGwSave({ storage, autoFlush: false, debounceMs: 0 }).get();
    expect(now.settings).toEqual(v2.settings);
    expect(now.best).toEqual(v2.best);
    expect(now.daily).toEqual(defaultDaily());
    expect(MIGRATIONS[2]!({ best: 1 })).toEqual({ best: 1, daily: defaultDaily() });
  });

  it('keeps the best per date: the first try sets it, a better one beats it', () => {
    const a = recordDaily(defaultDaily(), '2026-12-14', night());
    expect(a).toMatchObject({ first: true, beaten: false });
    expect(a.daily.days['2026-12-14']).toEqual({ time: 200, level: 8, kills: 90, won: false });
    const worse = recordDaily(a.daily, '2026-12-14', night({ time: 150, kills: 300 }));
    expect(worse).toMatchObject({ first: false, beaten: false });
    expect(worse.daily.days['2026-12-14']!.time).toBe(200);
    const better = recordDaily(worse.daily, '2026-12-14', night({ time: 260 }));
    expect(better.beaten).toBe(true);
    expect(better.best.time).toBe(260);
    // Dawn beats any night without it.
    const dawn = recordDaily(better.daily, '2026-12-14', night({ time: 100, won: true }));
    expect(dawn.beaten).toBe(true);
  });

  it('counts a streak of days in a row, and a missed day ends it', () => {
    let d = defaultDaily();
    d = recordDaily(d, '2026-12-30', night()).daily;
    expect(d.streak).toBe(1);
    d = recordDaily(d, '2026-12-30', night()).daily;
    expect(d.streak).toBe(1);
    d = recordDaily(d, '2026-12-31', night()).daily;
    d = recordDaily(d, '2027-01-01', night()).daily;
    expect(d.streak).toBe(3);
    expect(dailyStreak(d, '2027-01-01')).toBe(3);
    expect(dailyStreak(d, '2027-01-02')).toBe(3);
    expect(dailyStreak(d, '2027-01-03')).toBe(0);
    d = recordDaily(d, '2027-01-03', night()).daily;
    expect(d.streak).toBe(1);
    // A clock set back does not touch the streak.
    const back = recordDaily(d, '2026-11-01', night()).daily;
    expect(back.streak).toBe(1);
    expect(back.last).toBe('2027-01-03');
  });

  it('repairs a bad record and keeps only the latest dates', () => {
    expect(repairDaily('junk')).toEqual(defaultDaily());
    const days: Record<string, unknown> = { 'not-a-date': { time: 5 }, '2026-02-30': { time: 5 } };
    for (let i = 0; i < DAILY_KEEP + 10; i++) days[addDays('2026-01-01', i)] = { time: i, won: 1 };
    const r = repairDaily({ days, streak: -4, last: '2026-03-10' });
    expect(Object.keys(r.days)).toHaveLength(DAILY_KEEP);
    expect(r.days['2026-01-01']).toBeUndefined();
    expect(r.days[addDays('2026-01-01', DAILY_KEEP + 9)]).toMatchObject({ won: false });
    expect(r.streak).toBe(1);
  });
});
