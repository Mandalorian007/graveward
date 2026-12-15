/**
 * Wave 4 in the sim: the two unions and two vows at work in the practice yard, the Awakened
 * Oaths each changing their skill, the deeds that earn a vow, and the midnight rite.
 */
import { describe, expect, it } from 'vitest';
import { MIDNIGHT_RITE } from '../../content/rites';
import { botChoice, kiteInput } from '../bot';
import {
  createBuild,
  DEATHWATCH_NEAR,
  DEATHWATCH_SECONDS,
  UNMARKED_SEALS,
  unionAim,
} from '../build';
import { K_SHAMBLER, PHASE_ACTIVE } from '../enemies';
import { stepGround } from '../ground';
import { createRandom } from '../rng';
import { createRun, createSim } from '../run';
import type { OwnedSkill, RiteId, Run, RunEvent, RunInput, SkillId } from '../types';
import { placeCandle } from './candles';

const own = (id: SkillId, rank = 1, oath: OwnedSkill['oath'] = null): OwnedSkill => ({
  id,
  rank,
  oath,
  endless: 0,
});

interface Tally {
  run: Run;
  events: RunEvent[];
  damage: Map<string, number>;
  parts: Map<string, number>;
}

function practice(skills: OwnedSkill[], seconds: number, rites: RiteId[] = []): Tally {
  const run = createRun({ seed: 'wave4', classId: 'warden', practice: { skills, rites } });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const buf: RunEvent[] = [];
  const events: RunEvent[] = [];
  const damage = new Map<string, number>();
  const parts = new Map<string, number>();
  const steps = Math.round(seconds * 60);
  for (let s = 0; s < steps; s++) {
    if (run.pending) break;
    const a = s / 600;
    input.moveX = Math.cos(a) * 0.35;
    input.moveZ = Math.sin(a) * 0.35;
    run.step(input, 1 / 60);
    run.drainEvents(buf);
    for (const e of buf) {
      events.push({ ...e });
      if (e.type === 'hit' && e.skill) damage.set(e.skill, (damage.get(e.skill) ?? 0) + e.amount);
    }
    for (const a2 of run.view.actors) {
      const k = `${a2.skill}/${a2.part}#`;
      parts.set(k, (parts.get(k) ?? 0) + 1);
    }
  }
  return { run, events, damage, parts };
}

const chainCount = (t: Tally, id: string, to?: SkillId) =>
  t.events.filter((e) => e.type === 'chain' && e.chainId === id && (!to || e.to === to)).length;

describe('the new unions', () => {
  it('the deal and the bot work toward a union only once one half holds its Oath', () => {
    const b = createBuild('warden', createRandom(1));
    b.skills = [own('coffin-nails', 5), own('hearse-wheel', 3)];
    expect(unionAim(b)).toBe(null);
    b.skills = [own('coffin-nails', 6, 'oath'), own('hearse-wheel', 3)];
    expect(unionAim(b)).toBe('breaking-wheel');
    // Of two unions in reach, the one whose halves stand higher.
    b.skills.push(own('last-words', 6, 'oath'), own('murder-of-ravens', 5));
    expect(unionAim(b)).toBe('carrion-verdict');
  });

  it('Carrion Verdict names, the flock falls on the Named, then names the next', () => {
    const t = practice([own('coffin-nails', 3), own('carrion-verdict', 6)], 30);
    expect(t.damage.get('carrion-verdict') ?? 0).toBeGreaterThan(0);
    const named = t.events.filter((e) => e.type === 'state' && e.state === 'named').length;
    expect(named).toBeGreaterThan(2);
    expect(chainCount(t, 'carrion-call', 'carrion-verdict')).toBeGreaterThan(0);
    expect(chainCount(t, 'pecked-where-they-stand', 'carrion-verdict')).toBeGreaterThan(0);
    expect(t.parts.get('carrion-verdict/raven#') ?? 0).toBeGreaterThan(0);
    const ravens = t.run.view.actors.filter((a) => a.skill === 'carrion-verdict');
    expect(ravens.filter((a) => a.part === 'raven').length).toBe(6);
  });

  it('Breaking Wheel pins on the way out and breaks the Pinned on the way back', () => {
    const t = practice([own('breaking-wheel', 6)], 30);
    expect(t.damage.get('breaking-wheel') ?? 0).toBeGreaterThan(0);
    expect(t.events.some((e) => e.type === 'state' && e.state === 'pinned')).toBe(true);
    expect(chainCount(t, 'nailed-and-broken', 'breaking-wheel')).toBeGreaterThan(0);
    expect(t.parts.get('breaking-wheel/nail#') ?? 0).toBeGreaterThan(0);
    expect(t.parts.get('breaking-wheel/wheel#') ?? 0).toBeGreaterThan(0);
  });
});

describe('the vows at work', () => {
  it('Unmarked Grave opens pits under the crowd and swallows the weak', () => {
    const t = practice([own('gravediggers-arc', 3), own('unmarked-grave', 1)], 30);
    expect(
      t.events.filter((e) => e.type === 'cast' && e.skill === 'unmarked-grave').length,
    ).toBeGreaterThan(0);
    expect(t.damage.get('unmarked-grave') ?? 0).toBeGreaterThan(0);
    expect(t.parts.get('unmarked-grave/pit#') ?? 0).toBeGreaterThan(0);
    const kills = t.events.filter((e) => e.type === 'kill').length;
    expect(kills).toBeGreaterThan(0);
  });

  it('Unmarked Grave at rank 5 opens more than at rank 1', () => {
    const lo = practice([own('unmarked-grave', 1)], 30).damage.get('unmarked-grave') ?? 0;
    const hi = practice([own('unmarked-grave', 5)], 30).damage.get('unmarked-grave') ?? 0;
    expect(hi).toBeGreaterThan(lo);
  });

  it('Deathwatch bites, and its swarm is drawn', () => {
    const t = practice([own('coffin-nails', 3), own('deathwatch', 3)], 30);
    expect(t.damage.get('deathwatch') ?? 0).toBeGreaterThan(0);
    expect(t.events.some((e) => e.type === 'cast' && e.skill === 'deathwatch')).toBe(true);
    const swarms = t.run.view.actors.filter((a) => a.part === 'swarm');
    expect(swarms.length).toBe(2);
    for (const s of swarms) expect(s.scale).toBeGreaterThanOrEqual(0);
  });
});

describe('Awakened Oaths change their skill', () => {
  const pairs: [SkillId, string][] = [
    ['coffin-nails', 'nail'],
    ['hearse-wheel', 'wheel'],
    ['murder-of-ravens', 'raven'],
  ];
  for (const [id, part] of pairs) {
    it(`${id}: the Awakened Oath draws differently from the Oath`, () => {
      const a = practice([own(id, 6, 'oath')], 15).parts.get(`${id}/${part}#`) ?? 0;
      const b = practice([own(id, 6, 'awakened')], 15).parts.get(`${id}/${part}#`) ?? 0;
      expect(b).not.toBe(a);
      expect(b).toBeGreaterThan(0);
    });
  }

  it('Crown of Nails throws a full ring', () => {
    const run = createRun({
      seed: 'crown',
      classId: 'warden',
      practice: { skills: [own('coffin-nails', 6, 'awakened')] },
    });
    let most = 0;
    for (let s = 0; s < 300; s++) {
      run.step({ moveX: 0, moveZ: 0 }, 1 / 60);
      most = Math.max(most, run.view.actors.filter((a) => a.part === 'nail').length);
    }
    expect(most).toBeGreaterThanOrEqual(12);
  });

  it('Vespers lights candles where the toll stops', () => {
    const t = practice([own('passing-bell', 6, 'awakened')], 12);
    expect(t.events.some((e) => e.type === 'state' && e.state === 'candlelight')).toBe(true);
    const plain = practice([own('passing-bell', 6, 'oath')], 12);
    expect(plain.events.some((e) => e.type === 'state' && e.state === 'candlelight')).toBe(false);
  });

  it("Vespers candles are the Passing Bell's: their burn is credited to it", () => {
    const t = practice([own('passing-bell', 6, 'awakened')], 12);
    const lit = t.run.view.ground.filter((g) => g.kind === 'candle');
    expect(lit.length).toBeGreaterThan(0);
    expect(t.damage.get('vigil-candles') ?? 0).toBe(0);
  });

  it('Roll Call names three at once', () => {
    const run = createRun({
      seed: 'roll',
      classId: 'warden',
      practice: { skills: [own('last-words', 6, 'awakened')] },
    });
    let most = 0;
    for (let s = 0; s < 1200; s++) {
      run.step({ moveX: 0.2, moveZ: 0 }, 1 / 60);
      let n = 0;
      const v = run.view.enemies;
      for (let i = 0; i < v.count; i++) if (v.states[i]! & 8) n++;
      most = Math.max(most, n);
    }
    expect(most).toBe(3);
  });

  // The last three Awakened Oaths each do more of their skill's work than the skill at rank 5,
  // and the hound's (which gives up the Oath's Marrow Pack) about as much as the Oath.
  const hits = (t: Tally, id: SkillId) =>
    t.events.filter((e) => e.type === 'hit' && e.skill === id).length;
  const more: [SkillId, string][] = [
    ['fence-line', 'Driven Deep spears what stands on a row again'],
    ['censer', 'Live Coals flings coals into the crowd'],
    ['restless-hound', 'Wild Hunt runs down eight of the dead in turn'],
  ];
  for (const [id, what] of more) {
    it(what, () => {
      const plain = hits(practice([own(id, 5)], 20), id);
      const oath = hits(practice([own(id, 6, 'oath')], 20), id);
      const woke = hits(practice([own(id, 6, 'awakened')], 20), id);
      expect(plain).toBeGreaterThan(0);
      expect(woke).toBeGreaterThan(plain);
      expect(woke).toBeGreaterThan(oath * 0.8);
    });
  }

  it('Hungry Earth moves its plots', () => {
    const run = createRun({
      seed: 'hungry',
      classId: 'warden',
      practice: { skills: [own('grasping-plot', 6, 'awakened')] },
    });
    let moved = false;
    const first = new Map<number, number>();
    for (let s = 0; s < 900 && !moved; s++) {
      run.step({ moveX: 0, moveZ: 0 }, 1 / 60);
      for (const g of run.view.ground) {
        if (g.kind !== 'plot') continue;
        const at = g.x * 1000 + g.z;
        const was = first.get(g.id);
        if (was === undefined) first.set(g.id, at);
        else if (Math.abs(was - at) > 0.5) moved = true;
      }
    }
    expect(moved).toBe(true);
  });
});

const CANDLE: OwnedSkill = { id: 'vigil-candles', rank: 1, oath: null, endless: 0 };

describe('earning a vow by deed', () => {
  it('the deeds are three seals and 90 s of candlelight with the dead within 3 m', () => {
    expect(UNMARKED_SEALS).toBe(3);
    expect(DEATHWATCH_SECONDS).toBe(90);
    expect(DEATHWATCH_NEAR).toBe(3);
  });

  it('Deathwatch counts candlelight only while one of the dead is close', () => {
    const sim = createSim({
      seed: 'watch',
      classId: 'warden',
      practice: { skills: [], keepsakes: [], gear: {}, rites: [] },
    });
    const w = sim.w;
    const h = w.hero;
    placeCandle(w, CANDLE, h.x, h.z);
    const step = () => {
      w.grid.rebuild(w.en, h.x, h.z);
      stepGround(w, 1);
    };
    step();
    expect(w.heroLit).toBe(true);
    expect(w.candleTime).toBe(0);
    const i = w.en.spawn(K_SHAMBLER, h.x + DEATHWATCH_NEAR + 2, h.z, 1, 0);
    w.en.view.phase[i] = PHASE_ACTIVE;
    w.en.hpMax[i] = 1e6;
    w.en.hp[i] = 1e6;
    step();
    expect(w.candleTime).toBe(0);
    w.en.view.x[i] = h.x + DEATHWATCH_NEAR - 1;
    step();
    expect(w.candleTime).toBe(1);
  });

  it('is announced once in a real night, and the vow then waits in the hand', () => {
    // A real (not practice) night: the deed is forced by the counters the director and the
    // ground keep, so the run's own check earns and announces it.
    const sim = createSim({ seed: 3, classId: 'warden' });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const buf: RunEvent[] = [];
    const seen = new Map<SkillId, number>();
    let steps = 0;
    let dealt = 0;
    while (sim.w.time < 40) {
      const p = sim.run.pending;
      if (p) {
        if (p.kind === 'level-up' && seen.size > 0 && dealt === 0) {
          // The next hand after the deed holds the earned vows.
          dealt = p.cards.filter(
            (c) => c.id === 'skill:unmarked-grave' || c.id === 'skill:deathwatch',
          ).length;
        }
        sim.run.choose(botChoice(sim.run)!);
        continue;
      }
      if (steps === 600) {
        sim.w.gravesSealed = UNMARKED_SEALS;
        sim.w.candleTime = DEATHWATCH_SECONDS;
      }
      sim.run.step(kiteInput(sim.run, input), 1 / 60);
      steps++;
      sim.run.drainEvents(buf);
      for (const e of buf)
        if (e.type === 'vow-earned') seen.set(e.skill, (seen.get(e.skill) ?? 0) + 1);
    }
    expect(seen.get('unmarked-grave')).toBe(1);
    expect(seen.get('deathwatch')).toBe(1);
    expect(sim.run.build.vowsEarned).toEqual(['unmarked-grave', 'deathwatch']);
    expect(dealt).toBe(2);
  }, 60000);
});

describe('the midnight rite', () => {
  it('a second rite is offered after the first elite falls, around five minutes, once', () => {
    const sim = createSim({ seed: 7, classId: 'warden' });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    let rites = 0;
    let midnightAt = -1;
    while (sim.w.time < MIDNIGHT_RITE.latest + 60) {
      const p = sim.run.pending;
      if (p?.kind === 'ended') break;
      if (p?.kind === 'rite') {
        rites++;
        if (p.midnight) {
          midnightAt = sim.w.time;
          expect(p.rites).toHaveLength(3);
          expect(p.rites).not.toContain(sim.run.build.rites[0]);
        }
      }
      if (p) {
        sim.run.choose(botChoice(sim.run)!);
        continue;
      }
      sim.run.step(kiteInput(sim.run, input), 1 / 60);
    }
    expect(rites).toBe(2);
    expect(midnightAt).toBeGreaterThanOrEqual(MIDNIGHT_RITE.at);
    expect(midnightAt).toBeLessThanOrEqual(MIDNIGHT_RITE.latest + 1);
    expect(sim.run.build.rites).toHaveLength(2);
  });
});

describe('the new rites in the yard', () => {
  it('the Quiet Hour lets left shards fade', () => {
    const run = createRun({
      seed: 'quiet',
      classId: 'warden',
      practice: { skills: [own('gravediggers-arc', 5)], rites: ['quiet-hour'] },
    });
    const plain = createRun({
      seed: 'quiet',
      classId: 'warden',
      practice: { skills: [own('gravediggers-arc', 5)] },
    });
    // Stand still far from nothing: shards pile up around the hero's reach in the plain night.
    for (let s = 0; s < 60 * 40; s++) {
      run.step({ moveX: 0, moveZ: 0 }, 1 / 60);
      plain.step({ moveX: 0, moveZ: 0 }, 1 / 60);
    }
    expect(run.view.shards.count).toBeLessThan(plain.view.shards.count);
  });

  it('the Bound Dead hits the marked harder and the unmarked softer', () => {
    const plain = practice([own('coffin-nails', 3)], 20).damage.get('coffin-nails') ?? 0;
    const bound = practice([own('coffin-nails', 3)], 20, ['bound-dead']).damage.get('coffin-nails');
    expect(bound).not.toBe(plain);
    const arcPlain = practice([own('gravediggers-arc', 1)], 20).damage.get('gravediggers-arc')!;
    const arcBound = practice([own('gravediggers-arc', 1)], 20, ['bound-dead']).damage.get(
      'gravediggers-arc',
    )!;
    expect(arcBound).toBeLessThan(arcPlain);
  });
});
