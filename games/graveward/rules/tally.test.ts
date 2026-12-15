/**
 * The night's tally: the counters by themselves, then whole seeded nights whose report must add
 * up to what the night itself counted.
 */
import { describe, expect, it } from 'vitest';
import { CHAINS } from '../content/skills';
import { botChoice, botInput } from './bot';
import { createRun, createSim } from './run';
import { TALLY, TALLY_SKILLS, Tally } from './tally';
import type { RunEvent, RunInput, RunResult } from './types';
import { ENEMY_KINDS } from './types';
import { GRAVE_CAP, SKILL_ORDER } from './world';

const DT = 1 / 60;
const NO_CHAINS = new Uint32Array(CHAINS.length);

/** Plays a night to its end (or `cap` seconds). `walk` false stands still, which gets you killed. */
function play(seed: string, walk: boolean, cap = 60 * 14): { result: RunResult; events: number } {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const ev: RunEvent[] = [];
  let events = 0;
  for (let i = 0; i < cap * 60; i++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') return { result: p.result, events };
      // Leave at the first dawn: the night is won.
      run.choose(p.kind === 'dawn' ? { kind: 'leave' } : botChoice(run)!);
      continue;
    }
    if (walk) botInput(run, input);
    run.step(input, DT);
    events += run.drainEvents(ev);
  }
  return { result: run.result!(), events };
}

describe('the tally by itself', () => {
  it('lists the skills in the world’s order', () => {
    expect(TALLY_SKILLS).toEqual(SKILL_ORDER);
  });

  it('adds up damage, kills and chains per skill, most damage first', () => {
    const t = new Tally();
    t.dealt(1, 30);
    t.dealt(2, 50);
    t.dealt(0, 5);
    t.dealt(2, -4);
    t.kill(0, 2, false, 1);
    t.kill(3, 1, true, 2);
    t.kill(0, 0, false, 2);
    t.chain('coffin-nails', 'hearse-wheel', 3);
    const s = t.stats(12.4, NO_CHAINS);
    expect(s.skills.map((k) => k.id)).toEqual(['coffin-nails', 'gravediggers-arc', 'hearse-wheel']);
    expect(s.skills[0]).toEqual({
      id: 'coffin-nails',
      damage: 50,
      kills: 1,
      chainsStarted: 1,
      chainsFinished: 0,
    });
    expect(s.skills[2]).toMatchObject({ damage: 0, chainsFinished: 1 });
    expect(s.damage).toBe(85);
    expect(s.damageOther).toBe(5);
    expect(s.killsByKind).toEqual({
      shambler: 2,
      wraith: 0,
      brute: 0,
      'grave-knight': 1,
      'bell-eater': 0,
    });
    expect(s.elitesKilled).toBe(1);
    expect(s.shards).toBe(12);
  });

  it('finds the best five seconds and the busiest second of chains', () => {
    const t = new Tally();
    for (let k = 0; k < 3; k++) t.kill(0, 1, false, 1 + k);
    for (let k = 0; k < 7; k++) t.kill(0, 1, false, 21 + k * 0.5);
    for (let k = 0; k < 4; k++) t.chain('coffin-nails', 'hearse-wheel', 30.1 + k * 0.2);
    t.chain('coffin-nails', 'hearse-wheel', 40);
    const s = t.stats(0, NO_CHAINS);
    expect(s.bestMoment).toEqual({ kills: 7, t: 20, seconds: TALLY.momentSeconds });
    expect(s.chainBurst).toEqual({ count: 4, t: 30 });
  });

  it('samples at a fixed cadence and halves a full timeline instead of growing', () => {
    const t = new Tally();
    let taken = 0;
    for (let time = 0; time < TALLY.sampleEvery * TALLY.sampleCap * 3; time += 0.5) {
      if (t.sampleDue(time)) {
        t.sample(time, 1 - (taken % 10) / 10, taken);
        taken++;
      }
    }
    const s = t.stats(0, NO_CHAINS);
    expect(s.timeline.every).toBe(TALLY.sampleEvery * 4);
    expect(s.timeline.life.length).toBe(s.timeline.dead.length);
    expect(s.timeline.life.length).toBeLessThanOrEqual(TALLY.sampleCap);
    expect(s.timeline.life.length).toBeGreaterThan(TALLY.sampleCap / 2);
    // A halved pair keeps its larger crowd, so the peak is never lost.
    expect(Math.max(...s.timeline.dead)).toBe(s.mostDead.count);
  });

  it('never drops a rare mark for a level-up', () => {
    const t = new Tally();
    for (let k = 0; k < 1000; k++) t.event({ type: 'level', level: k }, k);
    t.event({ type: 'elite-rise', enemyId: 1, kind: 'grave-knight', x: 0, z: 0 }, 1001);
    t.event({ type: 'boss', phase: 'rise' }, 1002);
    t.event({ type: 'boss', phase: 'rage' }, 1003);
    t.event({ type: 'boss', phase: 'dead' }, 1004);
    t.mark(1005, 'death');
    const marks = t.stats(0, NO_CHAINS).marks;
    expect(marks.filter((m) => m.kind === 'level').length).toBe(TALLY.markCap - TALLY.markReserve);
    expect(marks.slice(-4).map((m) => m.kind)).toEqual(['elite', 'boss', 'boss-dead', 'death']);
  });

  it('reads the last ten seconds: where the fall began, and who dealt the blows', () => {
    const t = new Tally();
    // An old blow, long healed, then a fall of four blows in three seconds.
    t.hurt(50, 10, 100, 0, 'touch', false);
    t.hurt(96, 12, 60, 0, 'touch', false);
    t.hurt(97, 12, 48, 0, 'touch', false);
    t.hurt(98.5, 24, 36, 3, 'cleave', true);
    t.hurt(99, 20, 12, 0, 'touch', false);
    const d = t.deathDetail(99, { x: 3, z: 4, fence01: 0.125, near: 34, onScreen: 80 }, 100);
    expect(d.lifeFrom).toBe(60);
    expect(d.fallSeconds).toBe(3);
    expect(d.elite).toBe(false);
    expect(d.near).toBe(34);
    expect(d.lookback).toBe(TALLY.lookback);
    expect(d.sources).toEqual([
      { by: 'shambler', attack: 'touch', elite: false, hits: 3, amount: 36 },
      { by: 'grave-knight', attack: 'cleave', elite: true, hits: 1, amount: 24 },
    ]);
  });

  it('a fall starts where life last stood highest, not at the first scratch', () => {
    const t = new Tally();
    // Scratches while life mends, then the real fall.
    t.hurt(91, 1, 80, 0, 'touch', false);
    t.hurt(93, 1, 82, 0, 'touch', false);
    t.hurt(96, 40, 84, 1, 'charge', false);
    t.hurt(98, 44, 44, 1, 'charge', false);
    const d = t.deathDetail(98, { x: 0, z: 0, fence01: 0, near: 2, onScreen: 9 }, 100);
    expect(d.lifeFrom).toBe(84);
    expect(d.fallSeconds).toBe(2);
  });

  it('a single blow is a fall of no length', () => {
    const t = new Tally();
    t.hurt(5, 30, 24, 4, 'slam', true);
    const d = t.deathDetail(5, { x: 0, z: 0, fence01: 0, near: 0, onScreen: 1 }, 100);
    expect(d).toMatchObject({ lifeFrom: 24, fallSeconds: 0, elite: true, lookback: 5 });
    expect(d.sources[0]).toMatchObject({ by: 'bell-eater', attack: 'slam', amount: 24 });
  });

  it('remembers only the latest blows, however many there were', () => {
    const t = new Tally();
    for (let k = 0; k < TALLY.hurtCap * 3; k++) t.hurt(k / 10, 1, 500 - k, 0, 'touch', false);
    const end = (TALLY.hurtCap * 3 - 1) / 10;
    const d = t.deathDetail(end, { x: 0, z: 0, fence01: 0, near: 0, onScreen: 0 }, 500);
    // Ten blows a second: the tally holds the last `hurtCap` of them, not the whole window.
    expect(d.sources[0]!.hits).toBe(TALLY.hurtCap);
    expect(d.fallSeconds).toBeCloseTo((TALLY.hurtCap - 1) / 10, 5);
  });
});

describe('a grave remembers who dug it', () => {
  it('credits the chains a grave starts to the skill that dug it, and none to the Shroud', () => {
    const sim = createSim({ seed: 'owner', classId: 'warden' });
    const w = sim.w;
    const arc = w.addGrave(1, 1);
    const plot = w.addGrave(2, 2, 'grasping-plot');
    const shroud = w.addGrave(3, 3, null);
    expect([arc.skill, plot.skill, shroud.skill]).toEqual([
      'gravediggers-arc',
      'grasping-plot',
      null,
    ]);
    for (const g of [arc, plot, shroud]) {
      w.chain('a-light-for-the-dead', 'gravediggers-arc', 'vigil-candles', g.x, g.z, 0, 0, g.skill);
    }
    const skills = sim.run.result!().stats!.skills;
    const row = (id: string) => skills.find((k) => k.id === id);
    expect(row('gravediggers-arc')?.chainsStarted).toBe(1);
    expect(row('grasping-plot')?.chainsStarted).toBe(1);
    // Three chains fired, and the candles set off every one of them.
    expect(row('vigil-candles')?.chainsFinished).toBe(3);
    expect(sim.run.result!().chainsFired).toBe(3);
  });

  it('credits the chains a Gravekeeper grave starts to the Gravekeeper, not to any skill', () => {
    const sim = createSim({ seed: 'keeper', classId: 'ossuarist', practice: { skills: [] } });
    const w = sim.w;
    const reach = w.cls.gravekeeper!.reach - 0.5;
    // Three of the dead fall in his ring: the third leaves his grave.
    for (let d = 0; d < w.cls.gravekeeper!.every; d++) {
      const i = w.en.spawn(0, w.hero.x + reach, w.hero.z + d * 0.1, 1, 0);
      w.en.view.phase[i] = 1;
      w.kill(i);
    }
    const kept = w.ground.live.find((g) => g.kind === 'grave');
    expect(kept?.keeper).toBe(true);
    expect(kept?.skill).toBeNull();
    const plot = w.addGrave(2, 2, 'grasping-plot');
    expect(plot.keeper).toBe(false);
    for (const g of [kept!, plot]) {
      w.chain(
        'the-graves-hold',
        'gravediggers-arc',
        'grasping-plot',
        g.x,
        g.z,
        0,
        0,
        g.skill,
        g.keeper,
      );
    }
    const stats = sim.run.result!().stats!;
    const row = (id: string) => stats.skills.find((k) => k.id === id);
    expect(stats.keeperChains).toBe(1);
    expect(row('grasping-plot')?.chainsStarted).toBe(1);
    expect(row('grasping-plot')?.chainsFinished).toBe(2);
    expect(row('gravediggers-arc')).toBeUndefined();
    // A night with no Gravekeeper graves says nothing of him.
    const warden = createSim({ seed: 'keeper', classId: 'warden' });
    expect(warden.run.result!().stats!.keeperChains).toBeUndefined();
  });

  it('the cap on graves still holds whoever dug them', () => {
    const w = createSim({ seed: 'owner-cap', classId: 'warden' }).w;
    for (let k = 0; k < GRAVE_CAP + 6; k++) w.addGrave(k, 0, k % 2 ? 'grasping-plot' : null);
    expect(w.ground.count('grave')).toBe(GRAVE_CAP);
  });
});

describe('the tally of a whole night', () => {
  const stood = play('tally-3', false);

  it('a night that ends in death says how, where and among how many', () => {
    const r = stood.result;
    expect(r.won).toBe(false);
    const d = r.death?.detail;
    expect(d).toBeDefined();
    if (!d) return;
    expect(d.sources.length).toBeGreaterThan(0);
    expect(d.sources.some((s) => s.by === r.death!.by && s.attack === r.death!.attack)).toBe(true);
    expect(d.lifeFrom).toBeGreaterThan(0);
    expect(d.lifeFrom).toBeLessThanOrEqual(d.lifeMax);
    expect(d.fallSeconds).toBeGreaterThanOrEqual(0);
    expect(d.fallSeconds).toBeLessThanOrEqual(r.time);
    expect(d.near).toBeGreaterThan(0);
    expect(d.onScreen).toBeGreaterThanOrEqual(d.near);
    expect(d.fence01).toBeGreaterThanOrEqual(0);
    expect(d.fence01).toBeLessThanOrEqual(1);
    expect(r.stats!.marks.at(-1)).toEqual({ t: Math.round(r.time * 100) / 100, kind: 'death' });
  });

  it('the numbers add up to what the night counted', () => {
    const r = stood.result;
    const s = r.stats!;
    const byKind = ENEMY_KINDS.reduce((n, k) => n + s.killsByKind[k], 0);
    expect(byKind).toBe(r.kills);
    // The same count by kind as the codex, which reads the kill events.
    for (const k of ENEMY_KINDS) expect(s.killsByKind[k]).toBe(r.codex!.slain[k] ?? 0);
    // Every kill belongs to the last skill that touched it, or to none (a shrine).
    expect(s.skills.reduce((n, k) => n + k.kills, 0)).toBeLessThanOrEqual(r.kills);
    expect(s.skills.reduce((n, k) => n + k.kills, 0)).toBeGreaterThan(r.kills * 0.9);
    const dealt = s.skills.reduce((n, k) => n + k.damage, 0) + s.damageOther;
    expect(Math.abs(dealt - s.damage)).toBeLessThanOrEqual(s.skills.length + 1);
    expect(s.damage).toBeGreaterThan(0);
    for (let k = 1; k < s.skills.length; k++) {
      expect(s.skills[k - 1]!.damage).toBeGreaterThanOrEqual(s.skills[k]!.damage);
    }
    expect(s.chains.reduce((n, c) => n + c.count, 0)).toBe(r.chainsFired);
    expect(s.chains.map((c) => c.id).sort()).toEqual([...r.chainsSeen].sort());
    // A grave the Grave Shroud dug starts a chain no skill is credited with.
    expect(
      s.skills.reduce((n, k) => n + k.chainsStarted, 0) + (s.keeperChains ?? 0),
    ).toBeLessThanOrEqual(r.chainsFired);
    expect(s.skills.reduce((n, k) => n + k.chainsFinished, 0)).toBe(r.chainsFired);
    expect(s.timeline.life.length).toBe(Math.floor(r.time / s.timeline.every));
    expect(s.timeline.dead.length).toBe(s.timeline.life.length);
    expect(s.marks.filter((m) => m.kind === 'level').length).toBe(r.level - 1);
    expect(s.bestMoment.kills).toBeGreaterThan(0);
    expect(s.bestMoment.kills).toBeLessThanOrEqual(r.kills);
    expect(s.damageTaken).toBeGreaterThan(0);
    expect(s.shards).toBeGreaterThan(0);
  });

  it('the same seed gives the same report', () => {
    const again = play('tally-3', false);
    expect(JSON.stringify(again.result.stats)).toBe(JSON.stringify(stood.result.stats));
    expect(JSON.stringify(again.result.death)).toBe(JSON.stringify(stood.result.death));
  });

  it('a night given up has its numbers and no death', () => {
    const { run } = createSim({ seed: 'tally-give-up', classId: 'warden', rite: undefined });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const ev: RunEvent[] = [];
    for (let i = 0; i < 60 * 40; i++) {
      const p = run.pending;
      if (p) run.choose(botChoice(run)!);
      else {
        botInput(run, input);
        run.step(input, DT);
        run.drainEvents(ev);
      }
    }
    const r = run.result!();
    expect(r.won).toBe(false);
    expect(r.death).toBeUndefined();
    expect(r.kills).toBeGreaterThan(0);
    expect(r.stats!.timeline.life.length).toBe(Math.floor(r.time / TALLY.sampleEvery));
    // Asking does not end the night.
    expect(run.pending?.kind).not.toBe('ended');
  });

  it('a night won at dawn marks the Bell-Eater rising and falling', () => {
    let won: RunResult | null = null;
    for (const seed of ['tally-dawn-1', 'tally-dawn-2', 'tally-dawn-3', 'tally-dawn-4']) {
      const r = play(seed, true).result;
      if (r.won) {
        won = r;
        break;
      }
    }
    expect(won, 'one of four bot nights reaches dawn').not.toBeNull();
    if (!won) return;
    const kinds = won.stats!.marks.map((m) => m.kind);
    expect(kinds).toContain('boss');
    expect(kinds).toContain('boss-dead');
    expect(kinds).toContain('elite');
    expect(kinds).toContain('reliquary');
    expect(kinds).not.toContain('death');
    expect(won.death).toBeUndefined();
    expect(won.stats!.killsByKind['bell-eater']).toBe(1);
    expect(won.stats!.elitesKilled).toBeGreaterThan(1);
  }, 120_000);
});
