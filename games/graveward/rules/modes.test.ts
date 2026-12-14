/**
 * The two modes beside the plain night: the practice yard (`RunOptions.yard`) and the daily night
 * (`rules/daily.ts`, `RunOptions.rule`). The first block is the promise the additive fields rest
 * on: a night that sets none of them is the night as it was.
 */
import { describe, expect, it } from 'vitest';
import { DAILY_RULES, NIGHT_RULES } from '../content/daily';
import { DEALT_SKILLS } from '../content/skills';
import { botChoice, kiteInput } from './bot';
import { addDays, dailyFor, dateKey, isDateKey } from './daily';
import { NIGHT } from './director';
import { createSim } from './run';
import type { RunEvent, RunInput, RunOptions, YardSetup } from './types';

const DT = 1 / 60;
const still: RunInput = { moveX: 0, moveZ: 0 };

/** Plays a kiter's night to `until` seconds (choices by the bot); returns the events seen. */
function play(opts: RunOptions, until: number, kite = true) {
  const sim = createSim(opts);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const out: RunEvent[] = [];
  let levelUps = 0;
  while (sim.w.time < until) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      if (p.kind === 'level-up') levelUps++;
      sim.run.choose(botChoice(sim.run)!);
      continue;
    }
    sim.run.step(kite ? kiteInput(sim.run, input) : still, DT);
    sim.run.drainEvents(out);
    for (const e of out) events.push({ ...e } as RunEvent);
  }
  return { sim, events, levelUps };
}

const yard = (over: Partial<YardSetup> = {}): YardSetup => ({
  build: {
    skills: [
      { id: 'passing-bell', rank: 6, oath: 'oath', endless: 0 },
      { id: 'pallbearers', rank: 6, oath: 'oath', endless: 0 },
    ],
    keepsakes: [{ id: 'whetstone', rank: 2 }],
    gear: { weapon: GEAR_WEAPON },
    rites: ['salt'],
  },
  startAt: 480,
  cantDie: false,
  cards: false,
  ...over,
});
const GEAR_WEAPON = 'long-spade' as const;

describe('a plain night is unchanged by the new fields', () => {
  it('mode "night" with no yard and no rule plays the same night', () => {
    const a = play({ seed: 41, classId: 'warden' }, 40);
    const b = play({ seed: 41, classId: 'warden', mode: 'night' }, 40);
    expect(b.sim.w.kills).toBe(a.sim.w.kills);
    expect(b.sim.w.hero.x).toBe(a.sim.w.hero.x);
    expect(b.sim.run.hud().hp).toBe(a.sim.run.hud().hp);
    expect(b.sim.run.hud().falls).toBeUndefined();
  });
});

describe('the daily night', () => {
  it('is the same night for everyone on a date, and a different one the next day', () => {
    const a = dailyFor('2026-12-14');
    expect(dailyFor('2026-12-14')).toEqual(a);
    expect(a.seed).toBeGreaterThan(0);
    expect(a.seed).toBeLessThan(2 ** 31);
    expect(DEALT_SKILLS).toContain(a.skill);
    expect(DAILY_RULES).toContain(a.rule);
    const seeds = new Set<number>();
    const rules = new Set<string>();
    const skills = new Set<string>();
    let key = '2026-01-01';
    for (let d = 0; d < 120; d++) {
      const n = dailyFor(key);
      seeds.add(n.seed);
      rules.add(n.rule);
      skills.add(n.skill);
      key = addDays(key, 1);
    }
    expect(seeds.size).toBe(120);
    expect(rules.size).toBe(DAILY_RULES.length);
    expect(skills.size).toBe(DEALT_SKILLS.length);
  });

  it('counts days across months, years and leap days', () => {
    expect(dateKey(2026, 3, 7)).toBe('2026-03-07');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(isDateKey('2026-02-29')).toBe(false);
    expect(isDateKey('2028-02-29')).toBe(true);
    expect(isDateKey('2026-1-01')).toBe(false);
    expect(isDateKey('nonsense')).toBe(false);
  });

  it('every rule names itself and says what it changes', () => {
    for (const id of DAILY_RULES) {
      const r = NIGHT_RULES[id];
      expect(r.id).toBe(id);
      expect(r.name.length).toBeGreaterThan(4);
      expect(r.text.endsWith('.')).toBe(true);
      expect(Object.keys(r.params).length).toBeGreaterThan(0);
    }
  });

  it('"the fonts are dry": a hurt Warden at a font is not healed and the font stays unlit', () => {
    const sim = createSim({ seed: 5, classId: 'warden', rule: 'dry-fonts', rite: 'salt' });
    const font = sim.w.shrines.find((s) => s.kind === 'font')!;
    sim.w.hero.x = font.x;
    sim.w.hero.z = font.z;
    sim.w.hero.hp = sim.w.hero.hpMax * 0.3;
    sim.run.step(still, DT);
    expect(font.ready01).toBe(0);
    expect(sim.w.hero.hp).toBeLessThan(sim.w.hero.hpMax * 0.35);

    const plain = createSim({ seed: 5, classId: 'warden', rite: 'salt' });
    const f2 = plain.w.shrines.find((s) => s.kind === 'font')!;
    plain.w.hero.x = f2.x;
    plain.w.hero.z = f2.z;
    plain.w.hero.hp = plain.w.hero.hpMax * 0.3;
    plain.run.step(still, DT);
    expect(plain.w.hero.hp).toBeGreaterThan(plain.w.hero.hpMax * 0.7);
  });

  it('"the dead are quicker" and "a crowded yard" scale the pace and the crowd', () => {
    const plain = createSim({ seed: 5, classId: 'warden', rite: 'salt' });
    const quick = createSim({ seed: 5, classId: 'warden', rite: 'salt', rule: 'quick-dead' });
    const crowd = createSim({ seed: 5, classId: 'warden', rite: 'salt', rule: 'crowded' });
    for (const s of [plain, quick, crowd]) s.w.time = 200;
    expect(quick.director.speedScale()).toBeCloseTo(plain.director.speedScale() * 1.2, 6);
    expect(crowd.director.target()).toBeCloseTo(plain.director.target() * 1.25, 6);
    expect(crowd.director.speedScale()).toBe(plain.director.speedScale());
  });

  it('"two reliquaries": a knight leaves two', () => {
    const sim = createSim({ seed: 5, classId: 'warden', rite: 'salt', rule: 'two-reliquaries' });
    expect(sim.w.rule.reliquaries).toBe(2);
    const plain = createSim({ seed: 5, classId: 'warden', rite: 'salt' });
    expect(plain.w.rule.reliquaries).toBe(1);
  });

  it('"the knight comes early": the first knight rises by 1:30, not 2:30', () => {
    const early = play({ seed: 12, classId: 'warden', rule: 'early-knight' }, 100);
    const first = early.events.find((e) => e.type === 'elite-rise');
    expect(first).toBeDefined();
    const plain = play({ seed: 12, classId: 'warden' }, 100);
    expect(plain.events.some((e) => e.type === 'elite-rise')).toBe(false);
  });
});

describe('the practice yard', () => {
  it('opens at the chosen minute with the build as set, no rite to choose and no Ossuary', () => {
    const sim = createSim({
      seed: 3,
      classId: 'warden',
      mode: 'practice',
      yard: yard(),
      unlocks: { startSkill: 'vigil-candles', headStart: 3 },
    });
    expect(sim.w.time).toBe(480);
    expect(sim.run.pending).toBeNull();
    expect(sim.run.build.skills.map((s) => [s.id, s.rank, s.oath])).toEqual([
      ['passing-bell', 6, 'oath'],
      ['pallbearers', 6, 'oath'],
    ]);
    expect(sim.run.build.gear.weapon).toBe(GEAR_WEAPON);
    expect(sim.run.build.rites).toEqual(['salt']);
    expect(sim.run.build.keepsakes).toEqual([{ id: 'whetstone', rank: 2 }]);
  });

  it('plays the minute it opens at: a crowd at once and a knight within half a minute', () => {
    const { sim, events } = play(
      { seed: 3, classId: 'warden', yard: yard({ cantDie: true }) },
      480 + 30,
    );
    expect(events.some((e) => e.type === 'elite-rise')).toBe(true);
    // The opening set pieces were passed over, not all raised at once.
    expect(sim.w.time).toBeGreaterThan(500);
  });

  it('with the cards off the build stays as set; with them on, shards still level you', () => {
    const off = play({ seed: 3, classId: 'warden', yard: yard({ cantDie: true }) }, 480 + 25);
    expect(off.levelUps).toBe(0);
    expect(off.sim.run.hud().level).toBe(1);
    const on = play(
      { seed: 3, classId: 'warden', yard: yard({ cantDie: true, cards: true }) },
      480 + 25,
    );
    expect(on.levelUps).toBeGreaterThan(0);
  });

  it('with "can\'t die" a Warden who stands still is never ended, and the falls are counted', () => {
    const setup = yard({ cantDie: true, startAt: 540, build: { ...yard().build, skills: [] } });
    const { sim } = play({ seed: 8, classId: 'warden', yard: setup }, 540 + 50, false);
    expect(sim.run.pending?.kind).not.toBe('ended');
    expect(sim.run.hud().falls).toBeGreaterThan(0);
    // And without it the same Warden falls.
    const mortal = play(
      { seed: 8, classId: 'warden', yard: { ...setup, cantDie: false } },
      590,
      false,
    );
    expect(mortal.sim.run.pending?.kind).toBe('ended');
  });

  it('is deterministic', () => {
    const a = play({ seed: 21, classId: 'warden', yard: yard({ startAt: 120 }) }, 150);
    const b = play({ seed: 21, classId: 'warden', yard: yard({ startAt: 120 }) }, 150);
    expect(b.sim.w.kills).toBe(a.sim.w.kills);
    expect(b.sim.w.hero.x).toBe(a.sim.w.hero.x);
  });

  it('charts the night from the minute it opened at, not from dusk', () => {
    const { sim } = play(
      { seed: 8, classId: 'warden', yard: yard({ startAt: 480, cantDie: true }) },
      520,
    );
    const t = sim.w.tally.stats(0, []).timeline;
    expect(t.from).toBe(480);
    // About one sample every two seconds since 8:00, none for the minutes before it.
    expect(t.life.length).toBeGreaterThanOrEqual(18);
    expect(t.life.length).toBeLessThanOrEqual(21);
  });

  it('never opens past the last minute before dawn', () => {
    const sim = createSim({ seed: 3, classId: 'warden', yard: yard({ startAt: 9999 }) });
    expect(sim.w.time).toBe(NIGHT.dawn - 60);
  });
});

describe('date arithmetic without a clock', () => {
  it('walks across months, years and leap days', async () => {
    const { addDays, isDateKey } = await import('./daily');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2000-03-01', -1)).toBe('2000-02-29');
    expect(addDays('2026-12-14', 400)).toBe('2028-01-18');
    expect(isDateKey('2023-02-29')).toBe(false);
    expect(isDateKey('2024-02-29')).toBe(true);
    expect(isDateKey('2026-13-01')).toBe(false);
  });
});
