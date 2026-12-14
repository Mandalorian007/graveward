/**
 * The second pacing pass, as tests: the wraith's lunge is fair and can be read, nothing stays
 * Pinned for good, and the life the HUD shows is a whole number.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GEAR } from '../content/gear';
import { NIGHT_STAGES } from '../content/night';
import { PRACTICE } from './director';
import { REACTION } from './elites';
import { K_SHAMBLER, K_WRAITH, KIND_STATS, PHASE_ACTIVE } from './enemies';
import { LUNGE, Lunges } from './lunge';
import { createSim } from './run';
import type { RunInput } from './types';
import { HERO, PIN } from './world';

let crowd = 0;
beforeAll(() => {
  crowd = PRACTICE.crowd;
  PRACTICE.crowd = 0;
});
afterAll(() => {
  PRACTICE.crowd = crowd;
});

const DT = 1 / 60;

/** An empty practice yard with one wraith `dist` metres up the yard, and a lunge rule to drive. */
function duel(dist: number, slow = false) {
  const sim = createSim({
    seed: 'lunge',
    classId: 'warden',
    practice: {
      skills: [],
      keepsakes: [],
      gear: slow ? { [GEAR['pallbearers-tread'].slot]: 'pallbearers-tread' } : {},
      rites: [],
    },
  });
  const en = sim.w.en;
  const i = en.spawn(K_WRAITH, 0, dist, 1, 1);
  en.hpMax[i] = 1e6;
  en.hp[i] = 1e6;
  en.view.phase[i] = PHASE_ACTIVE;
  const lunges = new Lunges(sim.w);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  let warned = 0;
  let hurt = 0;
  const go = (seconds: number, each?: (t: number) => void) => {
    for (let f = 0; f < Math.round(seconds * 60); f++) {
      each?.(f * DT);
      const before = sim.w.hero.hp;
      sim.run.step(input, DT);
      const mid = sim.w.hero.hp;
      lunges.step(DT, 1, 1);
      // Only what the lunge itself took: the wraith's touch is not what is under test.
      hurt += mid - sim.w.hero.hp;
      if (mid < before) sim.w.hero.hp = before - (mid - sim.w.hero.hp);
      for (const t of sim.run.view.telegraphs) if (t.kind === 'charge') warned++;
    }
  };
  return { sim, input, go, id: en.view.id[i]!, warned: () => warned, hurt: () => hurt };
}

describe("the wraith's lunge", () => {
  it('warns with the charge lane, then hurts a warden who stays in it', () => {
    const d = duel(5);
    d.go(LUNGE.windup + 1.2);
    expect(d.warned()).toBeGreaterThan(LUNGE.windup * 60 - 4);
    expect(d.hurt()).toBeGreaterThan(KIND_STATS[K_WRAITH]!.dmg * LUNGE.damage * 0.9);
  });

  it('leaves the slowest warden room to step out of the lane after seeing it', () => {
    const slowest = HERO.speed * (GEAR['pallbearers-tread'].mods.moveSpeed ?? 1);
    expect((LUNGE.windup - REACTION) * slowest).toBeGreaterThan(LUNGE.halfWidth + HERO.r);
    const d = duel(5, true);
    // Stand for the reaction time, then walk across the lane.
    d.go(LUNGE.windup + 1.2, (t) => {
      d.input.moveX = t >= REACTION ? 1 : 0;
    });
    expect(d.warned()).toBeGreaterThan(10);
    expect(d.hurt()).toBe(0);
  });

  it('early in the night never starts on a warden who is walking', () => {
    // Walk up the yard at it: the walk is up to speed before the wraith is in reach.
    const d = duel(14);
    d.input.moveZ = 1;
    d.go(2.5);
    expect(d.sim.w.time).toBeLessThan(LUNGE.leadFrom);
    expect(d.warned()).toBe(0);
    expect(d.hurt()).toBe(0);
  });

  it('is called off, warning and all, when the wraith is Pinned', () => {
    const d = duel(5);
    d.go(0.4);
    expect(d.sim.run.view.telegraphs.some((t) => t.kind === 'charge')).toBe(true);
    d.sim.w.pin(d.sim.w.en.find(d.id), 2, 'coffin-nails');
    d.go(0.1);
    expect(d.sim.run.view.telegraphs.some((t) => t.kind === 'charge')).toBe(false);
    expect(d.hurt()).toBe(0);
  });

  it('is rare all night, and comes back for the last two minutes', () => {
    expect(NIGHT_STAGES[0]!.lunge).toBe(0);
    for (const s of NIGHT_STAGES) expect(s.lunge).toBeLessThanOrEqual(LUNGE.slots);
    expect(NIGHT_STAGES[9]!.lunge).toBeGreaterThan(NIGHT_STAGES[6]!.lunge);
  });
});

describe('Pinned wears off', () => {
  it('nothing is held longer than the longest pin, and it walks a while before the next', () => {
    const sim = createSim({
      seed: 'pin',
      classId: 'warden',
      practice: { skills: [], keepsakes: [], gear: {}, rites: [] },
    });
    const en = sim.w.en;
    const i = en.spawn(K_SHAMBLER, 0, 12, 1, 0);
    en.hpMax[i] = 1e6;
    en.hp[i] = 1e6;
    en.speed[i] = 0;
    en.view.phase[i] = PHASE_ACTIVE;
    const id = en.view.id[i]!;
    let held = 0;
    let longest = 0;
    let stretch = 0;
    let shortestFree = 99;
    let free = 0;
    const total = 22;
    for (let f = 0; f < total * 60; f++) {
      const k = en.find(id);
      // Something tries to pin it every step, for half a minute each time.
      sim.w.pin(k, 30, 'coffin-nails');
      sim.run.step({ moveX: 0, moveZ: 0 }, DT);
      if (en.pinT[en.find(id)]! > 0) {
        if (free > 0 && held > 0) shortestFree = Math.min(shortestFree, free);
        free = 0;
        held += DT;
        stretch += DT;
        longest = Math.max(longest, stretch);
      } else {
        stretch = 0;
        free += DT;
      }
    }
    expect(longest).toBeLessThanOrEqual(PIN.most + 0.1);
    expect(shortestFree).toBeGreaterThanOrEqual(PIN.rest - 0.1);
    expect(held / total).toBeLessThan(PIN.most / (PIN.most + PIN.rest) + 0.05);
    expect(held / total).toBeGreaterThan(0.4);
  });
});

describe('the life the HUD shows', () => {
  it('is a whole number at its fullest, whatever the build', () => {
    for (const gear of [{}, { [GEAR['mourning-plate'].slot]: 'mourning-plate' }]) {
      const sim = createSim({
        seed: 'life',
        classId: 'warden',
        practice: { skills: [], keepsakes: [], gear, rites: ['mourning'] },
      });
      for (let stacks = 0; stacks < 12; stacks++) {
        sim.w.mourningStacks = stacks;
        expect(Number.isInteger(sim.w.fullLife())).toBe(true);
      }
    }
  });
});
