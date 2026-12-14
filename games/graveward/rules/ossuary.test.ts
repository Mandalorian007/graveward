/**
 * The Ossuary's rules: what the night is sent and what it does with it (`RunOptions.unlocks`),
 * what a night pays, and buying, shelves and the free respec. The first block is the promise the
 * contract change rests on: a night sent nothing is the night as it was.
 */
import { describe, expect, it } from 'vitest';
import { EARN, OSSUARY, TIER_NEEDS } from '../content/ossuary';
import { SKILLS } from '../content/skills';
import { botChoice, kiteInput } from './bot';
import { BASE_PICKUP_RADIUS, START_BANISHES, START_REROLLS } from './build';
import {
  afterNight,
  buy,
  buyState,
  cleanUnlocks,
  emptyOssuary,
  everyUnlock,
  NO_UNLOCKS,
  nightStart,
  type OssuaryState,
  remembranceFor,
  repairOssuary,
  respec,
  setStartKeepsake,
  setStartSkill,
  spent,
  startSkillChoices,
  tierOpen,
  UNLOCK_CAPS,
  unlocksFor,
} from './ossuary';
import { createSim } from './run';
import type { RunInput, RunOptions, RunResult, RunUnlocks } from './types';
import { HERO } from './world';

const DT = 1 / 60;

/** A kiter's night to `until` seconds, as one string: every choice opened and where it stood. */
function trace(unlocks: RunUnlocks | undefined, seed: number, until: number): string {
  const opts: RunOptions = { seed, classId: 'warden' };
  if (unlocks !== undefined) opts.unlocks = unlocks;
  const sim = createSim(opts);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const seen: string[] = [];
  while (sim.w.time < until) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      seen.push(`${p.kind}@${sim.w.time.toFixed(3)}`);
      sim.run.choose(botChoice(sim.run)!);
      continue;
    }
    sim.run.step(kiteInput(sim.run, input), DT);
  }
  const h = sim.run.hud();
  const b = sim.run.build;
  return [
    seen.join(','),
    `t=${sim.w.time.toFixed(4)} k=${h.kills} l=${h.level} hp=${h.hp.toFixed(5)}/${h.hpMax}`,
    `x=${sim.w.hero.x.toFixed(6)} z=${sim.w.hero.z.toFixed(6)} xp=${sim.w.xp}`,
    b.skills.map((s) => `${s.id}${s.rank}`).join(','),
    b.keepsakes.map((k) => `${k.id}${k.rank}`).join(','),
    `r${b.rerolls} b${b.banishes}`,
  ].join(' | ');
}

/** Answer the rite, then return the sim at the first moment after it. */
function afterDusk(unlocks: RunUnlocks | undefined, seed = 3) {
  const sim = createSim({ seed, classId: 'warden', unlocks });
  expect(sim.run.pending?.kind).toBe('rite');
  sim.run.choose(botChoice(sim.run)!);
  return sim;
}

const held = (...ids: string[]): OssuaryState => ({ ...emptyOssuary(), owned: ids });

describe('a night sent nothing is the night as it was', () => {
  it('no unlocks, an empty object and all zeroes give the same night, step for step', () => {
    for (const seed of [1, 5]) {
      const plain = trace(undefined, seed, 150);
      expect(trace({}, seed, 150)).toBe(plain);
      expect(
        trace(
          { rerolls: 0, banishes: 0, life: 0, reach: 0, headStart: 0, casket: false },
          seed,
          150,
        ),
      ).toBe(plain);
      expect(trace(unlocksFor(emptyOssuary()), seed, 150)).toBe(plain);
    }
  }, 120_000);

  it('is deterministic with unlocks too', () => {
    expect(trace(everyUnlock(), 2, 90)).toBe(trace(everyUnlock(), 2, 90));
  });

  it('an empty Ossuary sends an empty object', () => {
    expect(unlocksFor(emptyOssuary())).toEqual({});
    expect(cleanUnlocks(undefined)).toBe(NO_UNLOCKS);
    expect(cleanUnlocks({})).toEqual(NO_UNLOCKS);
  });
});

describe('what the night does with unlocks', () => {
  it('starts with the chosen skill, and the rest of the dice do not move', () => {
    const plain = createSim({ seed: 9, classId: 'warden' });
    const sim = createSim({ seed: 9, classId: 'warden', unlocks: { startSkill: 'vigil-candles' } });
    expect(sim.run.build.skills).toEqual([
      { id: 'vigil-candles', rank: 1, oath: null, endless: 0 },
    ]);
    expect(sim.run.pending).toEqual(plain.run.pending);
  });

  it('ignores a starting skill that cannot be dealt, and an unknown keepsake', () => {
    const plain = createSim({ seed: 9, classId: 'warden' });
    const sim = createSim({
      seed: 9,
      classId: 'warden',
      unlocks: {
        startSkill: 'ossuary-choir',
        startKeepsake: 'nope' as never,
      },
    });
    expect(sim.run.build).toEqual(plain.run.build);
  });

  it('carries a keepsake at rank 1, and more rerolls and banishes', () => {
    const sim = createSim({
      seed: 4,
      classId: 'warden',
      unlocks: { startKeepsake: 'tallow', rerolls: 2, banishes: 1 },
    });
    expect(sim.run.build.keepsakes).toEqual([{ id: 'tallow', rank: 1 }]);
    expect(sim.run.build.rerolls).toBe(START_REROLLS + 2);
    expect(sim.run.build.banishes).toBe(START_BANISHES + 1);
  });

  it('adds life and reach, and keeps them when the build is folded again', () => {
    const sim = afterDusk({ life: 15, reach: 0.5 });
    const plain = afterDusk(undefined);
    sim.run.step({ moveX: 0, moveZ: 0 }, DT);
    plain.run.step({ moveX: 0, moveZ: 0 }, DT);
    expect(sim.run.hud().hpMax - plain.run.hud().hpMax).toBe(15);
    expect(sim.w.mods.pickupRadius - plain.w.mods.pickupRadius).toBeCloseTo(0.5, 6);
    sim.rebuild();
    expect(sim.w.mods.pickupRadius - plain.w.mods.pickupRadius).toBeCloseTo(0.5, 6);
    expect(plain.w.mods.pickupRadius).toBeGreaterThanOrEqual(BASE_PICKUP_RADIUS);
  });

  it('clamps whatever it is sent', () => {
    const c = cleanUnlocks({
      rerolls: 99,
      banishes: 99,
      life: 1e6,
      reach: 40,
      headStart: 12,
      casket: true,
    });
    expect(c).toMatchObject({ ...UNLOCK_CAPS, casket: true });
    expect(
      cleanUnlocks({ rerolls: -3, life: Number.NaN, reach: Number.POSITIVE_INFINITY }),
    ).toEqual(NO_UNLOCKS);
    expect(cleanUnlocks({ rerolls: 1.9 }).rerolls).toBe(1);
  });

  it('a head start is a card owed at dusk, at level 2', () => {
    const sim = afterDusk({ headStart: 1 });
    expect(sim.run.pending?.kind).toBe('level-up');
    expect(sim.run.hud().level).toBe(2);
    sim.run.choose(botChoice(sim.run)!);
    expect(sim.run.pending).toBeNull();
    // The plain night opens with nothing owed.
    expect(afterDusk(undefined).run.pending).toBeNull();
  });

  it('a casket is a reliquary at dusk', () => {
    const sim = afterDusk({ casket: true });
    expect(sim.run.pending?.kind).toBe('reliquary');
  });

  it('the practice yard takes none of it', () => {
    const sim = createSim({
      seed: 1,
      classId: 'warden',
      practice: {},
      unlocks: everyUnlock(),
    });
    const plain = createSim({ seed: 1, classId: 'warden', practice: {} });
    expect(sim.run.build).toEqual(plain.run.build);
    expect(sim.run.pending).toBeNull();
  });

  it('with everything held, a Warden who stands still is still dead long before dawn', () => {
    const sim = createSim({ seed: 6, classId: 'warden', unlocks: everyUnlock() });
    const still: RunInput = { moveX: 0, moveZ: 0 };
    let result: RunResult | null = null;
    while (!result) {
      const p = sim.run.pending;
      if (p?.kind === 'ended') result = p.result;
      else if (p) sim.run.choose(botChoice(sim.run)!);
      else sim.run.step(still, DT);
    }
    expect(result.won).toBe(false);
    expect(result.time).toBeLessThan(420);
  });
});

describe('the catalogue', () => {
  it('has 15 to 25 niches with unique ids, plain copy and a price', () => {
    expect(OSSUARY.length).toBeGreaterThanOrEqual(15);
    expect(OSSUARY.length).toBeLessThanOrEqual(25);
    expect(new Set(OSSUARY.map((e) => e.id)).size).toBe(OSSUARY.length);
    expect(new Set(OSSUARY.map((e) => e.name)).size).toBe(OSSUARY.length);
    for (const e of OSSUARY) {
      expect(e.cost).toBeGreaterThan(0);
      expect(e.effect.endsWith('.')).toBe(true);
      expect(e.effect.length).toBeLessThanOrEqual(90);
    }
  });

  it('every rank needs the rank below, on the same shelf or a lower one', () => {
    for (const e of OSSUARY) {
      if (!e.needs) continue;
      const below = OSSUARY.find((x) => x.id === e.needs);
      expect(below, e.id).toBeDefined();
      expect(below!.tier).toBeLessThanOrEqual(e.tier);
      expect(below!.cost).toBeLessThan(e.cost);
    }
  });

  it('every shelf can be opened from the shelves below it', () => {
    for (const tier of [2, 3, 4] as const) {
      const below = OSSUARY.filter((e) => e.tier < tier).length;
      expect(below).toBeGreaterThanOrEqual(TIER_NEEDS[tier - 1]!);
    }
  });

  it('holding everything stays inside what the night will take', () => {
    const all = held(...OSSUARY.map((e) => e.id));
    const u = unlocksFor({ ...all, lastLost: true });
    expect(u.rerolls).toBe(UNLOCK_CAPS.rerolls);
    expect(u.banishes).toBe(UNLOCK_CAPS.banishes);
    expect(u.life).toBe(UNLOCK_CAPS.life);
    expect(u.reach).toBe(UNLOCK_CAPS.reach);
    expect(u.headStart).toBe(UNLOCK_CAPS.headStart);
    // Small on purpose: 15% life, a fifth more reach.
    expect(UNLOCK_CAPS.life / HERO.life).toBeLessThanOrEqual(0.15);
    expect(UNLOCK_CAPS.reach / BASE_PICKUP_RADIUS).toBeLessThanOrEqual(0.2);
  });

  it('is paced: one short lost night or two buys the first niche, the lot takes 25 to 40', () => {
    const cheapest = Math.min(...OSSUARY.map((e) => e.cost));
    const shortLoss = remembranceFor(night({ time: 240, elitesSlain: 1 })).total;
    expect(shortLoss * 2).toBeGreaterThanOrEqual(cheapest);
    const total = OSSUARY.reduce((n, e) => n + e.cost, 0);
    // Measured over 12 seeded bot nights: about 59 a night (docs/design/ossuary.md).
    expect(total / 59).toBeGreaterThanOrEqual(25);
    expect(total / 59).toBeLessThanOrEqual(40);
  });
});

function night(over: Partial<RunResult>): RunResult {
  return {
    won: false,
    time: 300,
    level: 8,
    kills: 100,
    build: {} as RunResult['build'],
    chainsSeen: [],
    chainsFired: 0,
    dawnAt: 600,
    ...over,
  };
}

describe('what a night pays', () => {
  it('a lost night still pays for its time and its elites', () => {
    const pay = remembranceFor(night({ time: 305, elitesSlain: 2 }));
    expect(pay.total).toBe(15 + 2 * EARN.elite);
    expect(pay.lines.map((l) => l.label)).toEqual(['5:05 survived', '2 Grave Knights']);
  });

  it('a won night pays for the time to dawn, the Bell-Eater and the dawn', () => {
    const pay = remembranceFor(night({ won: true, time: 640, elitesSlain: 5, bossSlain: true }));
    expect(pay.total).toBe(30 + 5 * EARN.elite + EARN.boss + EARN.dawn);
  });

  it('staying past dawn pays for each exit reached, even if you fall after it', () => {
    const fell = remembranceFor(night({ time: 1210, bossSlain: true, elitesSlain: 0 }));
    expect(fell.total).toBe(30 + EARN.boss + 2 * EARN.exit);
  });

  it('a result from before the Ossuary (no elite count) pays for its time', () => {
    expect(remembranceFor(night({ time: 100 })).total).toBe(5);
    expect(remembranceFor(night({ time: 3 })).total).toBe(0);
  });

  it('banking a night adds it, counts it, and notes a loss for the Ember', () => {
    const a = afterNight(emptyOssuary(), night({ time: 400 }));
    expect(a.earned).toBe(20);
    expect(a.state).toMatchObject({ remembrance: 20, earned: 20, nights: 1, lastLost: true });
    const b = afterNight(a.state, night({ won: true, time: 600 }));
    expect(b.state.lastLost).toBe(false);
    expect(b.state.remembrance).toBe(20 + 30 + EARN.dawn);
  });
});

describe('buying', () => {
  const rich = (): OssuaryState => ({ ...emptyOssuary(), remembrance: 5000, earned: 5000 });

  it('takes the price and holds the niche; too dear or held twice changes nothing', () => {
    const poor = { ...emptyOssuary(), remembrance: 25 };
    expect(buyState(poor, 'iron-hand')).toBe('ok');
    expect(buyState(poor, 'reroll-1')).toBe('poor');
    expect(buy(poor, 'reroll-1')).toBe(poor);
    const got = buy(poor, 'iron-hand');
    expect(got).toMatchObject({ remembrance: 5, owned: ['iron-hand'] });
    expect(buy(got, 'iron-hand')).toBe(got);
    expect(buy(got, 'no-such-niche')).toBe(got);
  });

  it('a shelf opens when enough niches are held, and a rank waits on the one below', () => {
    let s = rich();
    expect(tierOpen(s, 2)).toBe(false);
    expect(buyState(s, 'banish-1')).toBe('locked');
    for (const id of ['iron-hand', 'reach-1', 'ember']) s = buy(s, id);
    expect(tierOpen(s, 2)).toBe(true);
    expect(buyState(s, 'banish-1')).toBe('ok');
    expect(buyState(s, 'reroll-2')).toBe('needs');
    s = buy(buy(s, 'reroll-1'), 'reroll-2');
    expect(s.owned).toContain('reroll-2');
  });

  it('everything can be bought in catalogue order', () => {
    let s = rich();
    for (const e of OSSUARY) s = buy(s, e.id);
    expect(s.owned.length).toBe(OSSUARY.length);
    expect(spent(s)).toBe(5000 - s.remembrance);
  });

  it('respec is free: every price comes back and the choices reset', () => {
    let s = rich();
    for (const id of ['iron-hand', 'reroll-1', 'reach-1', 'keep-tallow']) s = buy(s, id);
    s = setStartSkill(s, 'coffin-nails');
    s = setStartKeepsake(s, 'tallow');
    expect(unlocksFor(s)).toEqual({
      rerolls: 1,
      reach: 0.25,
      startSkill: 'coffin-nails',
      startKeepsake: 'tallow',
    });
    const back = respec(s);
    expect(back).toMatchObject({ remembrance: 5000, owned: [], startSkill: null });
    expect(back.earned).toBe(5000);
    expect(unlocksFor(back)).toEqual({});
  });

  it('you can only choose what you hold', () => {
    let s = rich();
    expect(setStartSkill(s, 'coffin-nails')).toBe(s);
    expect(setStartKeepsake(s, 'whetstone')).toBe(s);
    s = buy(s, 'iron-hand');
    expect(startSkillChoices(s).every((id) => SKILLS[id].school === 'iron')).toBe(true);
    expect(setStartSkill(s, 'vigil-candles')).toBe(s);
    expect(setStartSkill(s, 'hearse-wheel').startSkill).toBe('hearse-wheel');
  });

  it('the Ember lights only after a lost night, and only if held', () => {
    expect(unlocksFor({ ...held('ember'), lastLost: true }).headStart).toBe(1);
    expect(unlocksFor({ ...held('ember'), lastLost: false }).headStart).toBeUndefined();
    expect(unlocksFor({ ...emptyOssuary(), lastLost: true }).headStart).toBeUndefined();
  });

  it('says what the next night starts with', () => {
    expect(nightStart(emptyOssuary())).toEqual({
      skill: null,
      keepsake: null,
      rerolls: START_REROLLS,
      banishes: START_BANISHES,
      life: HERO.life,
      ember: false,
      casket: false,
    });
    expect(nightStart(held('reroll-1', 'life-1', 'banish-1'))).toMatchObject({
      rerolls: START_REROLLS + 1,
      banishes: START_BANISHES + 1,
      life: HERO.life + 5,
    });
  });
});

describe('repairing a stored Ossuary', () => {
  it('anything that is not one becomes an empty one', () => {
    expect(repairOssuary(undefined)).toEqual(emptyOssuary());
    expect(repairOssuary('junk')).toEqual(emptyOssuary());
    expect(repairOssuary([])).toEqual(emptyOssuary());
  });

  it('drops unknown and doubled niches and choices it cannot make, keeps the rest', () => {
    const r = repairOssuary({
      remembrance: 41.7,
      earned: 12,
      nights: 3,
      owned: ['iron-hand', 'gone', 'iron-hand', 7],
      startSkill: 'vigil-candles',
      startKeepsake: 'tallow',
      lastLost: true,
    });
    expect(r).toEqual({
      remembrance: 41,
      earned: 41,
      nights: 3,
      owned: ['iron-hand'],
      startSkill: null,
      startKeepsake: null,
      lastLost: true,
    });
    expect(repairOssuary({ owned: ['iron-hand'], startSkill: 'hearse-wheel' }).startSkill).toBe(
      'hearse-wheel',
    );
  });
});
