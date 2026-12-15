/**
 * Twenty seeded nights played by the bot. These guard the shape of the night (elites, the boss,
 * level pace, dawn) and the sim's health (no NaN, no stuck choice, determinism, step cost).
 */
import { describe, expect, it } from 'vitest';
import { GEAR } from '../content/gear';
import { botChoice, botInput } from './bot';
import { availableUnion } from './build';
import { PRACTICE } from './director';
import { createRun } from './run';
import type { Run, RunEvent, RunInput } from './types';
import { GRAVE_CAP, SHARD_GATHER } from './world';

const DT = 1 / 60;
/** Long enough for the boss fight after 10:00 to end on most seeds. */
const CAP = 60 * 60 * 14;

interface Night {
  seed: string;
  end: number;
  ended: boolean;
  won: boolean;
  firstElite: number;
  bossRise: number;
  /** The bot wore the Veiled Helm: every elite, the Bell-Eater too, is warned of first. */
  helm: boolean;
  /** Seconds the Bell-Eater fight took (-1 if it never ended in its death). */
  bossFight: number;
  /** Both halves of the union stood at rank 6 / the union was offered / the vow was taken. */
  unionReady: boolean;
  unionOffered: boolean;
  vow: boolean;
  /** The most shards and open graves on the floor at once (sampled each second). */
  maxShards: number;
  maxGraves: number;
  levelAt600: number;
  /** Seconds to the first chain (-1 for none), and how many different chains fired. */
  firstChain: number;
  chains: number;
  nan: boolean;
  stuck: boolean;
  trace: number;
}

function finite(run: Run): boolean {
  const v = run.view;
  const h = v.hero;
  if (!Number.isFinite(h.x + h.z + h.yaw + run.hud().hp01)) return false;
  const e = v.enemies;
  for (let i = 0; i < e.count; i++) {
    if (!Number.isFinite(e.x[i]! + e.z[i]! + e.hp01[i]!)) return false;
  }
  return true;
}

function night(seed: string, cap = CAP): Night {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const ev: RunEvent[] = [];
  const out: Night = {
    seed,
    end: 0,
    ended: false,
    won: false,
    firstElite: -1,
    bossRise: -1,
    helm: false,
    bossFight: -1,
    unionReady: false,
    unionOffered: false,
    vow: false,
    maxShards: 0,
    maxGraves: 0,
    levelAt600: -1,
    firstChain: -1,
    chains: 0,
    nan: false,
    stuck: false,
    trace: 0,
  };
  let choices = 0;
  const chains = new Set<string>();
  for (let s = 0; s < cap; ) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') {
        out.ended = true;
        out.won = p.result.won;
        break;
      }
      if (p.kind === 'reliquary' && p.union) out.unionOffered = true;
      const c = botChoice(run);
      // A pending choice the bot cannot answer, or one that never clears, is stuck.
      if (!c || ++choices > 40) {
        out.stuck = true;
        break;
      }
      run.choose(c);
      if (availableUnion(run.build)) out.unionReady = true;
      continue;
    }
    choices = 0;
    botInput(run, input);
    run.step(input, DT);
    s++;
    run.drainEvents(ev);
    const t = run.hud().time;
    for (const e of ev) {
      if (e.type === 'elite-rise' && out.firstElite < 0) out.firstElite = t;
      if (e.type === 'boss' && e.phase === 'rise' && out.bossRise < 0) out.bossRise = t;
      if (e.type === 'boss' && e.phase === 'dead') out.bossFight = t - out.bossRise;
      if (e.type === 'vow') out.vow = true;
      if (e.type === 'chain') {
        if (out.firstChain < 0) out.firstChain = t;
        chains.add(e.chainId);
      }
    }
    if (out.levelAt600 < 0 && t >= 600) out.levelAt600 = run.hud().level;
    if (s % 60 === 0) {
      if (!finite(run)) out.nan = true;
      out.maxShards = Math.max(out.maxShards, run.view.shards.count);
      let graves = 0;
      for (const g of run.view.ground) if (g.kind === 'grave') graves++;
      out.maxGraves = Math.max(out.maxGraves, graves);
      const h = run.view.hero;
      out.trace = (out.trace * 31 + Math.round(h.x * 100) + Math.round(h.z * 100)) | 0;
    }
  }
  out.end = run.hud().time;
  out.chains = chains.size;
  out.helm = Object.values(run.build.gear).includes('veiled-helm');
  return out;
}

describe('twenty bot nights', () => {
  const nights: Night[] = [];
  const all = () => {
    if (nights.length === 0) for (let i = 1; i <= 20; i++) nights.push(night(`night-${i}`));
    return nights;
  };

  it('play out without NaN or a stuck choice', () => {
    for (const n of all()) {
      expect(n.nan, n.seed).toBe(false);
      expect(n.stuck, n.seed).toBe(false);
    }
  }, 600_000);

  it('raise the first elite at about 2:30', () => {
    for (const n of all()) {
      if (n.end < 150) continue;
      expect(n.firstElite, n.seed).toBeGreaterThanOrEqual(145);
      expect(n.firstElite, n.seed).toBeLessThanOrEqual(160);
    }
  }, 600_000);

  it('reach about level 22 by 10:00', () => {
    const levels = all()
      .map((n) => n.levelAt600)
      .filter((l) => l > 0)
      .sort((a, b) => a - b);
    const median = levels[Math.floor(levels.length / 2)]!;
    expect(median).toBeGreaterThanOrEqual(19);
    expect(median).toBeLessThanOrEqual(26);
  }, 600_000);

  it('raise the Bell-Eater at 10:00 on every night that lives that long', () => {
    const lived = all().filter((n) => n.end >= 600);
    // Round 3: the night is meant to take about half of those who walk it.
    expect(lived.length).toBeGreaterThanOrEqual(5);
    // Under the Veiled Helm the Bell-Eater is warned of first: it rises when the warning runs
    // out, within `warn` seconds of 10:00 (less if the helm came during the warning's wait).
    const warn = GEAR['veiled-helm'].params.warn ?? 0;
    for (const n of lived) {
      if (!n.helm) expect(n.bossRise, n.seed).toBeCloseTo(600, 0);
      else {
        expect(n.bossRise, n.seed).toBeGreaterThanOrEqual(599.5);
        expect(n.bossRise, n.seed).toBeLessThanOrEqual(600 + warn + 0.5);
      }
    }
  }, 600_000);

  it('the bot sees dawn on some nights and not on most', () => {
    const won = all().filter((n) => n.won).length;
    // Measured 7 of 20 in round 3 (it was 15 of 20 when a walking warden was hardly touched).
    // The bot turns back for fonts and graves, so it does worse than the kiter's one in two.
    expect(won).toBeGreaterThanOrEqual(5);
    expect(won).toBeLessThanOrEqual(13);
  }, 600_000);

  it('the Bell-Eater fight is never under 20 s, and about a minute on a typical night', () => {
    const fights = all()
      .map((n) => n.bossFight)
      .filter((f) => f > 0)
      .sort((a, b) => a - b);
    expect(fights.length).toBeGreaterThanOrEqual(5);
    // Measured 28 s at the least and 56 s in the middle (it was 11 s and 91 s before the hide).
    // Over 60 nights: 29 s at the least, 44 s in the middle; the median of a set of twenty ran
    // 40, 68 and 42 s on nights 1-20, 21-40 and 41-60 (seven to eleven fights each, a long tail),
    // so the band is 30 to 100 s, wide enough for one set's swing.
    expect(fights[0]!).toBeGreaterThanOrEqual(20);
    const median = fights[Math.floor(fights.length / 2)]!;
    expect(median).toBeGreaterThanOrEqual(30);
    expect(median).toBeLessThanOrEqual(100);
  }, 600_000);

  it('offer the union on every night that holds both halves, and earn the vow more often', () => {
    const ready = all().filter((n) => n.unionReady);
    // Measured: both halves on 3 of 20 nights (8 of 40), the vow taken on 13 of 20.
    expect(ready.length).toBeGreaterThanOrEqual(1);
    for (const n of ready) expect(n.unionOffered, n.seed).toBe(true);
    const vows = all().filter((n) => n.vow).length;
    expect(vows).toBeGreaterThan(ready.length);
    expect(vows).toBeGreaterThanOrEqual(8);
  }, 600_000);

  it('never litter the floor: shards gather and old graves close', () => {
    for (const n of all()) {
      expect(n.maxShards, n.seed).toBeLessThanOrEqual(SHARD_GATHER.most);
      expect(n.maxGraves, n.seed).toBeLessThanOrEqual(GRAVE_CAP);
    }
  }, 600_000);

  it('show a first chain inside three and a half minutes, and several different chains a night', () => {
    // The first dead are fodder that one blow kills, so a chain needs the second skill to reach
    // a mark before the first skill has finished the job: about half a minute later than it was.
    const soon = all().filter((n) => n.firstChain >= 0 && n.firstChain <= 210).length;
    expect(soon).toBeGreaterThanOrEqual(18);
    const kinds = all()
      .map((n) => n.chains)
      .sort((a, b) => a - b);
    expect(kinds[Math.floor(kinds.length / 2)]!).toBeGreaterThanOrEqual(3);
  }, 600_000);
});

describe('the sim', () => {
  it('is deterministic per seed', () => {
    const a = night('same', 60 * 60 * 4);
    const b = night('same', 60 * 60 * 4);
    expect(a.trace).toBe(b.trace);
    expect(a.end).toBe(b.end);
    expect(night('other', 60 * 60 * 4).trace).not.toBe(a.trace);
  }, 120_000);

  it('steps in under 2 ms (median) with 400 of the dead', () => {
    // The practice yard filled to a crowd, with a full build of six skills casting.
    PRACTICE.crowd = 440;
    try {
      const skills = (
        [
          'gravediggers-arc',
          'coffin-nails',
          'hearse-wheel',
          'vigil-candles',
          'passing-bell',
          'murder-of-ravens',
        ] as const
      ).map((id) => ({ id, rank: 1, oath: null, endless: 0 }));
      const run = createRun({ seed: 'crowd', classId: 'warden', practice: { skills } });
      const input: RunInput = { moveX: 0, moveZ: 0 };
      const ev: RunEvent[] = [];
      const times: number[] = [];
      for (let s = 0; s < 60 * 120 && times.length < 900; s++) {
        input.moveX = Math.cos(s / 300) * 0.5;
        input.moveZ = Math.sin(s / 300) * 0.5;
        const crowd = run.view.enemies.count >= 400;
        const t0 = performance.now();
        run.step(input, DT);
        if (crowd) times.push(performance.now() - t0);
        run.drainEvents(ev);
      }
      expect(times.length).toBeGreaterThan(300);
      times.sort((a, b) => a - b);
      expect(times[Math.floor(times.length / 2)]!).toBeLessThan(2);
    } finally {
      PRACTICE.crowd = 60;
    }
  }, 120_000);
});
