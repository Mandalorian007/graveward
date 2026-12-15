import { describe, expect, it } from 'vitest';
import { botChoice, botInput } from '../rules/bot';
import { createRun } from '../rules/run';
import type { RunInput, RunResult } from '../rules/types';
import {
  NIGHT_LIMITS,
  type NightStart,
  nightBegunPayload,
  nightEndedPayload,
  tierOf,
} from './payload';

const base: RunResult = {
  won: false,
  time: 312.8,
  level: 17,
  kills: 1234,
  build: { rites: ['salt'] } as unknown as RunResult['build'],
  chainsSeen: [],
  chainsFired: 0,
  dawnAt: 600,
  death: { by: 'brute', attack: 'touch', text: "A Brute's touch" } as RunResult['death'],
  elitesSlain: 2,
  bossSlain: false,
};
const start: NightStart = { classId: 'warden', rite: 'salt', daily: false };

describe('night_begun', () => {
  it('carries the class, the rite when there is one, and daily only on the daily night', () => {
    expect(nightBegunPayload(start)).toEqual({ class: 'warden', rite: 'salt' });
    expect(nightBegunPayload({ classId: 'lamplighter', rite: undefined, daily: true })).toEqual({
      class: 'lamplighter',
      daily: true,
    });
    // Strict on the hub: an optional key left out is absent, never undefined.
    expect(Object.keys(nightBegunPayload({ classId: 'warden', daily: false }))).toEqual(['class']);
  });
});

describe('night_ended', () => {
  it('fills every field from the result, with exactly the declared keys', () => {
    const p = nightEndedPayload(start, base, 400_500);
    expect(p).toEqual({
      won: false,
      duration_ms: 400_500,
      play_seconds: 312,
      class: 'warden',
      rite: 'salt',
      level: 17,
      slain: 1234,
      elites: 2,
      boss_felled: false,
      tier: 0,
      death_by: "A Brute's touch",
    });
  });

  it('counts the Bell-Eater among the elites, and says no cause on a won night', () => {
    const won = { ...base, won: true, bossSlain: true, death: undefined };
    const p = nightEndedPayload({ ...start, daily: true }, won, 700_000);
    expect(p.elites).toBe(3);
    expect(p.boss_felled).toBe(true);
    expect(p.daily).toBe(true);
    expect('death_by' in p).toBe(false);
    // A won night never names a killer, even if the result held one.
    expect('death_by' in nightEndedPayload(start, { ...base, won: true }, 1)).toBe(false);
  });

  it('leaves death_by out of a night given up (nothing killed you)', () => {
    const p = nightEndedPayload(start, { ...base, death: undefined }, 1000);
    expect('death_by' in p).toBe(false);
    expect(p.won).toBe(false);
  });

  it('takes the rite from the build when none was sworn before the night', () => {
    expect(nightEndedPayload({ ...start, rite: undefined }, base, 1).rite).toBe('salt');
    const none = { ...base, build: { rites: [] } as unknown as RunResult['build'] };
    expect('rite' in nightEndedPayload({ ...start, rite: undefined }, none, 1)).toBe(false);
  });

  it('keeps durations honest: the larger of wall clock and play, play never past it', () => {
    // A tab hidden mid-night: the wall clock runs on, play does not.
    expect(nightEndedPayload(start, base, 900_000)).toMatchObject({
      duration_ms: 900_000,
      play_seconds: 312,
    });
    // A dev speed-up (or a clock that went back): play time is the floor.
    expect(nightEndedPayload(start, base, 10_000)).toMatchObject({
      duration_ms: 312_000,
      play_seconds: 312,
    });
    expect(nightEndedPayload(start, base, -5)).toMatchObject({ duration_ms: 312_000 });
    expect(nightEndedPayload(start, base, 1e12).duration_ms).toBe(NIGHT_LIMITS.durationMs);
  });

  it('sends whole, non-negative, capped numbers and a short cause', () => {
    const wild = {
      ...base,
      time: Number.NaN,
      level: 5000,
      kills: 9_999_999,
      elitesSlain: -3,
      death: { ...base.death, text: `  ${'A Grave Knight '.repeat(10)}` } as RunResult['death'],
    };
    const p = nightEndedPayload(start, wild, 12.7);
    expect(p).toMatchObject({ duration_ms: 12, play_seconds: 0, level: 999, slain: 1_000_000 });
    expect(p.elites).toBe(0);
    expect(p.death_by?.length).toBe(NIGHT_LIMITS.deathBy);
    expect(p.death_by?.startsWith('A Grave Knight')).toBe(true);
    for (const v of Object.values(p)) {
      if (typeof v === 'number') expect(Number.isInteger(v) && v >= 0).toBe(true);
    }
  });
});

describe('tier', () => {
  it('counts the stays in the night marks', () => {
    const marks = (kinds: string[]) =>
      ({ stats: { marks: kinds.map((kind, t) => ({ t, kind })) } }) as unknown as RunResult;
    expect(tierOf(marks(['level', 'boss', 'boss-dead', 'stay', 'elite', 'stay']))).toBe(2);
    expect(tierOf(marks(['level', 'death']))).toBe(0);
    expect(tierOf({})).toBe(0);
  });

  it('matches the run view on a real night that stays past dawn', () => {
    // The yard at 8:00 with a full build and no death: dawn, then the exits after it.
    const run = createRun({
      seed: 3,
      classId: 'warden',
      mode: 'practice',
      yard: {
        build: {
          skills: [
            { id: 'passing-bell', rank: 6, oath: 'oath', endless: 0 },
            { id: 'pallbearers', rank: 6, oath: 'oath', endless: 0 },
          ],
          keepsakes: [],
          gear: {},
          rites: ['salt'],
        },
        startAt: 480,
        cantDie: true,
        cards: false,
      },
    });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    let stays = 0;
    let result: RunResult | null = null;
    for (let i = 0; i < 60 * 60 * 20 && !result; i++) {
      const p = run.pending;
      if (p?.kind === 'ended') result = p.result;
      else if (p?.kind === 'dawn' && p.nextExitAt !== null && stays < 2) {
        stays++;
        run.choose({ kind: 'stay' });
      } else if (p) {
        const c = botChoice(run);
        if (c) run.choose(c);
      } else {
        botInput(run, input);
        run.step(input, 1 / 60);
      }
    }
    const tier = run.view.tier;
    expect(tier).toBeGreaterThan(0);
    const r = result ?? run.result?.();
    expect(r).toBeTruthy();
    if (!r) return;
    expect(tierOf(r)).toBe(tier);
    expect(nightEndedPayload(start, r, 0).tier).toBe(tier);
  }, 60_000);
});
