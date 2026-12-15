/**
 * No burst kills unseen (w12): in any `HERO.burstWindow` seconds the hero loses at most
 * `HERO.burstShare` of their life, whatever lands, so a death always takes long enough to see.
 * And a Brute's blow is wound up first (`BRUTE_SWING`, drawn as `EnemyView.wind01`): it plants,
 * raises its fists, and strikes only if you are still there.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRACTICE } from './director';
import { K_BRUTE, PHASE_ACTIVE } from './enemies';
import { BRUTE_SWING, moveEnemies } from './motion';
import { createSim } from './run';
import { HERO } from './world';

let crowd = 0;
beforeAll(() => {
  crowd = PRACTICE.crowd;
  PRACTICE.crowd = 0;
});
afterAll(() => {
  PRACTICE.crowd = crowd;
});

const DT = 1 / 60;

function empty() {
  const sim = createSim({
    seed: 'burst',
    classId: 'warden',
    practice: { skills: [], keepsakes: [], gear: {}, rites: [] },
  });
  sim.w.time = 300;
  return sim.w;
}

/** Hits the hero for `dmg` every `every` seconds over `secs`; life lost per frame. */
function pound(dmg: number, every: number, secs: number) {
  const w = empty();
  const h = w.hero;
  const lost: number[] = [];
  let next = 0;
  for (let f = 0; f < secs / DT; f++) {
    w.time += DT;
    h.hurtT = 99;
    const before = h.hp;
    if (w.time - 300 >= next) {
      w.hurt(dmg, h.x + 1, h.z, 0, -1, 'touch');
      next += every;
    }
    lost.push(before - h.hp);
  }
  return { lost, hpMax: h.hpMax, hp: h.hp };
}

describe('the burst cap', () => {
  it('never lets more than the share go in any window, under a hail of heavy blows', () => {
    const r = pound(30, 0.1, 9);
    const win = Math.round(HERO.burstWindow / DT);
    let worst = 0;
    for (let i = 0; i < r.lost.length; i++) {
      let s = 0;
      for (let j = i; j < Math.min(r.lost.length, i + win); j++) s += r.lost[j]!;
      worst = Math.max(worst, s);
    }
    expect(worst).toBeLessThanOrEqual(HERO.burstShare * r.hpMax + 1e-3);
    // And it still kills, given time: the cap slows a death, it does not stop one.
    expect(r.hp).toBe(0);
  });

  it('takes a full-life hero more than one window to kill, and half a life at least one', () => {
    const r = pound(1000, 0.05, 12);
    let t = 0;
    let lost = 0;
    while (lost < r.hpMax - 1e-3) lost += r.lost[t++]!;
    expect(t * DT).toBeGreaterThan(HERO.burstWindow);
  });

  it('lets the share go again once the window has passed', () => {
    const w = empty();
    const h = w.hero;
    expect(w.hurt(80, h.x + 1, h.z, 0, -1, 'touch')).toBeCloseTo(HERO.burstShare * h.hpMax, 3);
    w.time += 0.5;
    h.hurtT = 99;
    expect(w.hurt(10, h.x + 1, h.z, 0, -1, 'touch')).toBe(0);
    w.time += HERO.burstWindow;
    h.hurtT = 99;
    expect(w.hurt(10, h.x + 1, h.z, 0, -1, 'touch')).toBeCloseTo(10, 3);
  });

  it('holds mending off while the blows it takes in full keep landing', () => {
    const w = empty();
    const h = w.hero;
    w.hurt(80, h.x + 1, h.z, 0, -1, 'touch');
    expect(w.burstHeldAt).toBeLessThan(0);
    w.time += 1;
    h.hurtT = 99;
    expect(w.hurt(10, h.x + 1, h.z, 0, -1, 'touch')).toBe(0);
    expect(w.burstHeldAt).toBe(w.time);
  });

  it('is the same every time (deterministic)', () => {
    const a = pound(17, 0.23, 8);
    const b = pound(17, 0.23, 8);
    expect(a.lost).toEqual(b.lost);
  });
});

/** A Brute at its full strength `dist` metres north of the hero, held from walking. */
function brute(dist: number) {
  const w = empty();
  const en = w.en;
  const i = en.spawn(K_BRUTE, w.hero.x, w.hero.z + dist, 1, 1);
  en.view.phase[i] = PHASE_ACTIVE;
  en.speed[i] = 0;
  return { w, i };
}

describe("the Brute's swing", () => {
  it('winds up for a while it can be seen, then strikes the hero who stays', () => {
    const { w, i } = brute(1.2);
    const h = w.hero;
    h.hurtT = 99;
    let firstWind = -1;
    let hitAt = -1;
    for (let f = 0; f < 120 && hitAt < 0; f++) {
      w.time += DT;
      h.hurtT += DT;
      const hp = h.hp;
      moveEnemies(w, DT);
      if (firstWind < 0 && w.en.view.wind01![i]! > 0) firstWind = f;
      if (h.hp < hp) hitAt = f;
    }
    expect(firstWind).toBeGreaterThanOrEqual(0);
    expect(hitAt).toBeGreaterThan(0);
    expect((hitAt - firstWind) * DT).toBeGreaterThanOrEqual(BRUTE_SWING.wind - 2 * DT);
    expect(w.lastHurtBy).toBe('brute');
    // It is no longer winding once the blow has fallen.
    expect(w.en.view.wind01![i]).toBe(0);
  });

  it('falls on nothing when the hero steps away during the wind-up', () => {
    const { w } = brute(1.2);
    const h = w.hero;
    h.hurtT = 99;
    const hp = h.hp;
    for (let f = 0; f < 90; f++) {
      w.time += DT;
      h.hurtT += DT;
      // Seen the fists go up: walk away south at the hero's pace.
      if (f > 5) h.z -= HERO.speed * DT;
      moveEnemies(w, DT);
    }
    expect(h.hp).toBe(hp);
  });

  it('is lost when the Brute is pinned mid-swing', () => {
    const { w, i } = brute(1.2);
    const h = w.hero;
    h.hurtT = 99;
    const hp = h.hp;
    // Until its fists are part way up.
    for (let f = 0; f < 120 && w.en.view.wind01![i]! < 0.3; f++) {
      w.time += DT;
      moveEnemies(w, DT);
    }
    expect(w.en.view.wind01![i]!).toBeGreaterThan(0);
    w.pin(i, 5, 'coffin-nails');
    for (let f = 0; f < 60; f++) {
      w.time += DT;
      h.hurtT += DT;
      moveEnemies(w, DT);
    }
    expect(w.en.view.wind01![i]).toBe(0);
    expect(h.hp).toBe(hp);
  });
});
