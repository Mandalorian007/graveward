/**
 * The join-pass review, as tests: the things a player would call unfair or broken. Telegraphs
 * leave room to dodge, the hero stays in the yard, the dead walk round the stones, a long frame
 * cannot skip the sim, a pending choice holds the night still, and the Bell-Eater rises on time
 * and rages once.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GEAR } from '../content/gear';
import { botChoice, botInput } from './bot';
import { NIGHT, PRACTICE } from './director';
import { BOSS, KNIGHT, REACTION } from './elites';
import { K_BELL_EATER, K_SHAMBLER, KIND_STATS, PHASE_ACTIVE } from './enemies';
import { createSim, MAX_FRAME } from './run';
import type { OwnedSkill, RunEvent, RunInput, SkillId } from './types';
import { BOSS_HIDE, GRAVE_CAP, HERO, SHARD_GATHER } from './world';
import { YARD_HOME_RADIUS, YARD_OBSTACLES, yardDepth } from './yard';

let crowd = 0;
beforeAll(() => {
  crowd = PRACTICE.crowd;
  PRACTICE.crowd = 0;
});
afterAll(() => {
  PRACTICE.crowd = crowd;
});

const DT = 1 / 60;
const own = (id: SkillId, rank = 1): OwnedSkill => ({ id, rank, oath: null, endless: 0 });

function yard(skills: OwnedSkill[] = []) {
  return createSim({
    seed: 'review',
    classId: 'warden',
    practice: { skills, keepsakes: [], gear: {}, rites: [] },
  });
}

/** A real night past the rite choice. */
function night(seed: string) {
  const sim = createSim({ seed, classId: 'warden' });
  sim.run.choose({ kind: 'rite', rite: 'mourning' });
  return sim;
}

describe('telegraphs are fair', () => {
  // The slowest hero there is: Pallbearer's Tread.
  const slowest = HERO.speed * (GEAR['pallbearers-tread'].mods.moveSpeed ?? 1);
  /** Metres a player covers between seeing the warning (plus the reaction time) and the blow. */
  const room = (windup: number) => (windup - REACTION) * slowest;

  it('the slowest hero is slower than the plain one', () => {
    expect(slowest).toBeLessThan(HERO.speed);
  });

  it("the Grave Knight's cleave can be walked out of from anywhere inside it", () => {
    // From d metres out on the cleave's centre line you leave by the far rim or by the side,
    // whichever is nearer. The worst place to stand is where the two are equally far.
    let worst = 0;
    for (let d = 0; d <= KNIGHT.reach + HERO.r; d += 0.05) {
      const rim = KNIGHT.reach + HERO.r - d;
      const side = d * Math.sin(KNIGHT.half);
      worst = Math.max(worst, Math.min(rim, side));
    }
    expect(room(KNIGHT.windup)).toBeGreaterThan(worst);
  });

  it("the Bell-Eater's slam can be walked out of from its centre, and so can each follow-up", () => {
    expect(room(BOSS.slamWindup)).toBeGreaterThan(BOSS.slamRadius + HERO.r);
    expect(room(BOSS.followWindup)).toBeGreaterThan(BOSS.followRadius + HERO.r);
  });

  it("the Bell-Eater's charge can be sidestepped from the middle of its lane", () => {
    expect(room(BOSS.chargeWindup)).toBeGreaterThan(BOSS.chargeHalfWidth + HERO.r);
  });

  it("the Bell-Eater's toll can be outrun from right beside it", () => {
    // You stand touching the Bell-Eater. The ring leaves it when the windup ends and stops at
    // its full radius; you must be ahead of it the whole way.
    const start = KIND_STATS[K_BELL_EATER]!.r + HERO.r;
    const lead = start + room(BOSS.tollWindup);
    const ringTime = BOSS.tollRadius / BOSS.tollSpeed;
    for (let t = 0; t <= ringTime; t += 0.05) {
      expect(lead + slowest * t).toBeGreaterThan(BOSS.tollSpeed * t + HERO.r);
    }
  });
});

describe('the step', () => {
  it('a long frame advances the night by at most a quarter second, in small steps', () => {
    const sim = yard();
    sim.run.step({ moveX: 1, moveZ: 0 }, 5);
    expect(sim.w.time).toBeCloseTo(MAX_FRAME, 5);
    // The hero walked, and no further than a quarter second allows.
    expect(sim.w.hero.x).toBeGreaterThan(0.5);
    expect(sim.w.hero.x).toBeLessThanOrEqual(HERO.speed * MAX_FRAME + 1e-6);
  });

  it('a broken frame time does nothing', () => {
    const sim = yard();
    for (const dt of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0]) {
      sim.run.step({ moveX: 1, moveZ: 0 }, dt);
    }
    expect(sim.w.time).toBeLessThanOrEqual(MAX_FRAME);
    expect(Number.isFinite(sim.w.hero.x)).toBe(true);
  });

  it('one long frame and many short ones reach the same time', () => {
    const a = yard([own('gravediggers-arc')]);
    const b = yard([own('gravediggers-arc')]);
    a.run.step({ moveX: 0, moveZ: 1 }, 0.2);
    for (let k = 0; k < 12; k++) b.run.step({ moveX: 0, moveZ: 1 }, DT);
    expect(a.w.time).toBeCloseTo(b.w.time, 5);
    expect(a.w.hero.z).toBeCloseTo(b.w.hero.z, 3);
  });

  it('a pending choice holds the night still', () => {
    const sim = createSim({ seed: 'hold', classId: 'warden' });
    expect(sim.run.pending?.kind).toBe('rite');
    for (let k = 0; k < 120; k++) sim.run.step({ moveX: 1, moveZ: 0 }, DT);
    expect(sim.w.time).toBe(0);
    expect(sim.w.hero.x).toBe(0);
    expect(sim.run.view.enemies.count).toBe(0);
    const p = sim.run.pending;
    sim.run.choose({ kind: 'rite', rite: p?.kind === 'rite' ? p.rites[0]! : 'mourning' });
    expect(sim.run.pending).toBeNull();
    sim.run.step({ moveX: 1, moveZ: 0 }, DT);
    expect(sim.w.time).toBeGreaterThan(0);
  });
});

describe('the yard', () => {
  it('the hero cannot leave it, whichever way they push', () => {
    for (const [mx, mz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0.7, -0.7],
    ] as const) {
      const sim = yard();
      const input: RunInput = { moveX: mx, moveZ: mz };
      // Long enough to cross the whole yard; the edge is wherever that way ends.
      for (let k = 0; k < 60 * 60; k++) sim.run.step(input, DT);
      const h = sim.w.hero;
      const depth = yardDepth(h.x, h.z) - HERO.r;
      expect(depth).toBeGreaterThanOrEqual(0.5 - 1e-3);
      expect(depth).toBeLessThan(6);
    }
  });

  it('the hero never stands inside a stone', () => {
    const sim = yard();
    // Straight at the crypt.
    for (let k = 0; k < 60 * 6; k++) sim.run.step({ moveX: 0, moveZ: -1 }, DT);
    const h = sim.w.hero;
    for (const o of YARD_OBSTACLES) {
      expect(Math.hypot(h.x - o.x, h.z - o.z)).toBeGreaterThanOrEqual(o.r + HERO.r - 0.05);
    }
  });

  it('the dead walk round a stone to reach you', () => {
    const sim = yard();
    const en = sim.w.en;
    // Dead centre behind the crypt and behind a tree: the straight line to the hero is blocked.
    const crypt = YARD_OBSTACLES.find((o) => o.kind === 'crypt')!;
    const ids: number[] = [];
    // The stones of the chapel court, where the hero stands (the rest of the yard is out of
    // sight, and a straight line from there crosses more than one stone).
    const court = YARD_OBSTACLES.filter((o) => Math.hypot(o.x, o.z) < YARD_HOME_RADIUS);
    for (const o of court) {
      const d = Math.hypot(o.x, o.z);
      const i = en.spawn(K_SHAMBLER, o.x * (1 + (o.r + 2) / d), o.z * (1 + (o.r + 2) / d), 1, 0);
      en.view.phase[i] = PHASE_ACTIVE;
      ids.push(en.view.id[i]!);
    }
    expect(crypt.r).toBeGreaterThan(1);
    const far = Math.max(...court.map((o) => Math.hypot(o.x, o.z) + o.r + 2));
    const seconds = (far / KIND_STATS[K_SHAMBLER]!.speed) * 1.5;
    for (let k = 0; k < 60 * seconds; k++) sim.run.step({ moveX: 0, moveZ: 0 }, DT);
    for (const id of ids) {
      const i = en.find(id);
      expect(i).toBeGreaterThanOrEqual(0);
      const d = Math.hypot(en.view.x[i]!, en.view.z[i]!);
      expect(d, `the one behind obstacle ${ids.indexOf(id)}`).toBeLessThan(2.5);
    }
  });
});

describe('the bell', () => {
  it('a toll that knocks the dead back strikes each of them once', () => {
    const sim = yard([own('passing-bell', 5)]);
    const en = sim.w.en;
    const i = en.spawn(K_SHAMBLER, 0, 2, 1, 0);
    en.hpMax[i] = 1e5;
    en.hp[i] = 1e5;
    en.speed[i] = 0;
    en.view.phase[i] = PHASE_ACTIVE;
    const buf: RunEvent[] = [];
    let casts = 0;
    let hits = 0;
    for (let k = 0; k < 60 * 3.4; k++) {
      sim.run.step({ moveX: 0, moveZ: 0 }, DT);
      sim.run.drainEvents(buf);
      for (const e of buf) {
        if (e.type === 'cast' && e.skill === 'passing-bell') casts++;
        if (e.type === 'hit' && e.skill === 'passing-bell') hits++;
      }
    }
    expect(casts).toBe(1);
    expect(hits).toBe(1);
  });
});

describe('the Bell-Eater', () => {
  /** A night wound forward to just before dawn, with a hero that cannot die. */
  function dawn(helm: boolean) {
    const sim = night('dawn');
    if (helm) {
      sim.run.build.gear.helm = 'veiled-helm';
      sim.rebuild();
    }
    sim.w.time = NIGHT.dawn - 8;
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const buf: RunEvent[] = [];
    const seen: { phase: string; at: number }[] = [];
    let warned = -1;
    const go = (seconds: number, each?: () => void) => {
      for (let k = 0; k < 60 * seconds; k++) {
        while (sim.run.pending) {
          const c = botChoice(sim.run);
          if (!c) throw new Error('the bot has no answer');
          sim.run.choose(c);
        }
        sim.w.hero.hp = sim.w.hero.hpMax;
        each?.();
        sim.run.step(botInput(sim.run, input), DT);
        if (warned < 0 && sim.run.view.telegraphs.some((t) => t.kind === 'rise')) {
          warned = sim.w.time;
        }
        sim.run.drainEvents(buf);
        for (const e of buf) if (e.type === 'boss') seen.push({ phase: e.phase, at: sim.w.time });
      }
    };
    return { sim, go, seen, warned: () => warned };
  }

  it('rises at 10:00 exactly, with the Veiled Helm or without it', () => {
    for (const helm of [false, true]) {
      const d = dawn(helm);
      d.go(9);
      expect(d.seen.map((s) => s.phase)).toEqual(['rise']);
      expect(d.seen[0]!.at).toBeGreaterThan(NIGHT.dawn - 0.05);
      expect(d.seen[0]!.at).toBeLessThan(NIGHT.dawn + 0.1);
      if (helm) expect(d.seen[0]!.at - d.warned()).toBeGreaterThan(2.9);
      else expect(d.warned()).toBe(-1);
      expect(d.sim.run.hud().boss).not.toBeNull();
    }
  });

  it('rages once, at half life, and says so', () => {
    const d = dawn(false);
    d.go(9);
    const w = d.sim.w;
    const boss = () => w.en.find(w.bossId);
    expect(boss()).toBeGreaterThanOrEqual(0);
    // Down to just over half: no rage yet. (The test reaches past the hide to do it at once.)
    w.bossHide = Number.POSITIVE_INFINITY;
    w.hit(boss(), w.en.hp[boss()]! - w.en.hpMax[boss()]! * 0.55, null, false);
    d.go(1);
    expect(d.seen.map((s) => s.phase)).toEqual(['rise']);
    expect(d.sim.run.view.bossPhase).toBe(1);
    // Under half: it rages, once, however long it then lives.
    w.bossHide = Number.POSITIVE_INFINITY;
    w.hit(boss(), w.en.hpMax[boss()]! * 0.1, null, false);
    d.go(6);
    expect(d.seen.map((s) => s.phase)).toEqual(['rise', 'rage']);
    expect(d.sim.run.view.bossPhase).toBe(2);
  });

  it('an instant kill is only a heavy blow to it', () => {
    const d = dawn(false);
    d.go(9);
    const w = d.sim.w;
    const i = w.en.find(w.bossId);
    const before = w.en.hp[i]!;
    w.execute(i, 1e9, 'passing-bell');
    expect(w.en.alive(i)).toBe(true);
    expect(before - w.en.hp[i]!).toBeLessThanOrEqual(250 * 2);
    expect(before - w.en.hp[i]!).toBeGreaterThan(0);
  });

  it('no build fells it in under 20 s, however hard it hits', () => {
    const d = dawn(false);
    d.go(9);
    const w = d.sim.w;
    const boss = () => w.en.find(w.bossId);
    const full = w.en.hpMax[boss()]!;
    w.en.hp[boss()] = full;
    // The floor the hide sets, and the first blow still lands for more than a scratch.
    const floor = (1 - BOSS_HIDE.burst * BOSS_HIDE.perSecond) / BOSS_HIDE.perSecond;
    expect(floor).toBeGreaterThanOrEqual(25);
    expect(floor).toBeLessThanOrEqual(35);
    const from = w.time;
    const input: RunInput = { moveX: 0, moveZ: 0 };
    let first = -1;
    let felled = -1;
    for (let k = 0; k < 60 * (floor + 4) && felled < 0; k++) {
      const i = boss();
      const before = w.en.hp[i]!;
      w.hit(i, 1e9, null, false);
      if (boss() < 0) felled = w.time - from;
      else if (first < 0) first = before - w.en.hp[i]!;
      w.hero.hp = w.hero.hpMax;
      while (felled < 0 && d.sim.run.pending) {
        const c = botChoice(d.sim.run);
        if (!c) throw new Error('the bot has no answer');
        d.sim.run.choose(c);
      }
      if (felled < 0) d.sim.run.step(input, DT);
    }
    expect(first).toBeGreaterThan(full * 0.03);
    expect(felled).toBeGreaterThanOrEqual(20);
    expect(felled).toBeLessThanOrEqual(floor + 2);
  });
});

describe('the first minute', () => {
  /** Stand still from dusk (the bot picks the cards). Returns the time of death, or -1. */
  function stand(seed: string | number, until: number): number {
    const sim = createSim({ seed, classId: 'warden' });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    while (sim.w.time < until) {
      const p = sim.run.pending;
      if (p?.kind === 'ended') return sim.w.time;
      if (p) {
        const c = botChoice(sim.run);
        if (!c) throw new Error('the bot has no answer');
        sim.run.choose(c);
        continue;
      }
      sim.run.step(input, DT);
    }
    return -1;
  }

  it('standing still cannot kill you in the first 30 s', () => {
    for (let n = 1; n <= 24; n++) expect(stand(`night-${n}`, 30), `night-${n}`).toBe(-1);
    for (let n = 1; n <= 12; n++) expect(stand(n, 30), `seed ${n}`).toBe(-1);
  });

  it('standing still does kill you, on most nights inside two minutes', () => {
    // The first dead are fodder (weak, slow, soft-handed), but a wraith that finds you standing
    // lunges. Measured over 48 seeds: 75% dead by 2:00, most between 1:05 and 1:20, the rest
    // later, where a wraith is slow to find them (pace-still.test.ts holds 24 seeds to it). Ten
    // of ten here was luck; two standard errors under 75% of ten is five.
    let dead = 0;
    for (let n = 1; n <= 10; n++) {
      const died = stand(n, 120);
      if (died < 0) continue;
      expect(died, `seed ${n}`).toBeGreaterThanOrEqual(30);
      dead++;
    }
    expect(dead).toBeGreaterThanOrEqual(5);
  });

  it('the dead hit softly at first, and in full by 6:00', () => {
    expect(NIGHT.softStart).toBeLessThan(0.5);
    expect(NIGHT.softUntil).toBeGreaterThanOrEqual(30);
    expect(NIGHT.softUntil).toBeLessThanOrEqual(360);
  });
});

describe('the floor stays readable', () => {
  it('shards gather past a crowd, and gathering loses no xp', () => {
    const sim = night('shards');
    const sh = sim.w.shards;
    let x = 1;
    let total = 0;
    for (let k = 0; k < 5000; k++) {
      x = (x * 48271) % 2147483647;
      const a = (x % 6283) / 1000;
      const r = 2 + ((x >> 8) % 1500) / 100;
      const xp = 1 + (k % 3);
      total += xp;
      sh.add(Math.cos(a) * r, Math.sin(a) * r, xp);
    }
    expect(sh.view.count).toBeLessThanOrEqual(SHARD_GATHER.most);
    expect(sh.view.count).toBeGreaterThanOrEqual(SHARD_GATHER.loose);
    let sum = 0;
    for (let i = 0; i < sh.view.count; i++) sum += sh.view.xp[i]!;
    expect(sum).toBe(total);
  });

  it('a gathered shard gives all it holds when taken', () => {
    const sim = night('shards-taken');
    const sh = sim.w.shards;
    for (let k = 0; k < SHARD_GATHER.most; k++)
      sh.add(60 + (k % 20) * 9, 60 + Math.floor(k / 20) * 9, 1);
    // The floor is full: these three join the nearest shard, far from the hero.
    const n = sh.view.count;
    for (let k = 0; k < 3; k++) sh.add(sim.w.hero.x, sim.w.hero.z, 1);
    expect(sh.view.count).toBe(n);
    let big = 0;
    for (let i = 0; i < n; i++) big = Math.max(big, sh.view.xp[i]!);
    expect(big).toBe(4);
  });

  it('only so many graves lie open, and the oldest closes first', () => {
    const sim = night('graves');
    const w = sim.w;
    const first = w.addGrave(3, 0);
    for (let k = 1; k < GRAVE_CAP + 5; k++) w.addGrave(3 + k, 0);
    expect(w.ground.count('grave')).toBe(GRAVE_CAP);
    expect(first.x).not.toBe(3);
    expect(w.ground.live.some((g) => g.kind === 'grave' && g.x === 3)).toBe(false);
  });
});

describe('the union', () => {
  it('is carried to you as soon as both halves hold rank 6, without waiting for an elite', () => {
    const sim = night('union');
    const input: RunInput = { moveX: 0, moveZ: 0 };
    for (let k = 0; k < 30; k++) sim.run.step(input, DT);
    expect(sim.run.pending).toBeNull();
    sim.run.build.skills.length = 0;
    sim.run.build.skills.push(own('passing-bell', 6), own('pallbearers', 6));
    sim.rebuild();
    for (let k = 0; k < 5 && !sim.run.pending; k++) sim.run.step(input, DT);
    const p = sim.run.pending;
    expect(p?.kind).toBe('reliquary');
    if (p?.kind !== 'reliquary') return;
    expect(p.union).toBe('funeral-march');
    // Take a piece of gear instead, and it is not carried again (it waits in the next elite's
    // reliquary). A reliquary cannot be left empty-handed.
    expect(p.items.length).toBeGreaterThan(0);
    sim.run.choose({ kind: 'gear', gearId: p.items[0]! });
    expect(sim.run.pending?.kind).not.toBe('reliquary');
    for (let k = 0; k < 30; k++) sim.run.step(input, DT);
    expect(sim.run.pending?.kind).not.toBe('reliquary');
  });
});

describe('the end of the night', () => {
  it('a death says what killed you, in plain words, and when dawn was', () => {
    const sim = night('death');
    const input: RunInput = { moveX: 0, moveZ: 0 };
    for (let k = 0; k < 60 * 5; k++) sim.run.step(input, DT);
    // (w13: the opening wave rises near enough to be killed standing; answer any level-up.)
    for (let q = sim.run.pending; q; q = sim.run.pending) sim.run.choose(botChoice(sim.run)!);
    const en = sim.w.en;
    const i = en.spawn(K_SHAMBLER, 1, 0, 1, 1);
    let fired = 0;
    for (const n of sim.w.chainCount) fired += n;
    sim.w.chainCount[0]! += 7;
    sim.w.chainCount[1]! += 5;
    sim.w.hero.hp = 1;
    // The HUD carries the same count while the night is still on (a night given up reads it).
    expect(sim.run.hud().chainsFired).toBe(fired + 12);
    sim.w.hurt(50, 1, 0, 0, i, 'touch');
    sim.run.step(input, DT);
    const p = sim.run.pending;
    expect(p?.kind).toBe('ended');
    if (p?.kind !== 'ended') return;
    expect(p.result.won).toBe(false);
    expect(p.result.dawnAt).toBe(NIGHT.dawn);
    // Every chain that fired, not the kinds.
    expect(p.result.chainsFired).toBe(fired + 12);
    expect(p.result.death).toMatchObject({
      by: 'shambler',
      attack: 'touch',
      text: "A Shambler's touch",
    });
    // Ended is ended: the night no longer moves.
    const t = sim.w.time;
    sim.run.step(input, DT);
    expect(sim.w.time).toBe(t);
  });
});

describe('the reroll button', () => {
  it('the HUD knows when a reroll would change the hand, and an empty one spends nothing', () => {
    const sim = night('reroll');
    const input: RunInput = { moveX: 0, moveZ: 0 };
    let guard = 0;
    while (sim.run.pending?.kind !== 'level-up' && guard++ < 60 * 120) {
      sim.w.hero.hp = sim.w.hero.hpMax;
      sim.run.step(botInput(sim.run, input), DT);
    }
    expect(sim.run.pending?.kind).toBe('level-up');
    const hand = () => {
      const p = sim.run.pending;
      return p?.kind === 'level-up' ? p.cards.map((c) => c.id).join(',') : '';
    };
    expect(sim.run.hud().canReroll).toBe(true);
    const first = hand();
    const left = sim.run.build.rerolls;
    sim.run.choose({ kind: 'reroll' });
    expect(sim.run.build.rerolls).toBe(left - 1);
    expect(hand()).not.toBe(first);
    // None left: the button greys, and pressing it changes nothing.
    sim.run.build.rerolls = 0;
    sim.run.step(input, DT);
    const second = hand();
    sim.run.choose({ kind: 'reroll' });
    expect(hand()).toBe(second);
    expect(sim.run.build.rerolls).toBe(0);
  });
});
