/**
 * Pacing round 4, as tests: the thrown headstone, the grasping earth and the Grave Knight's
 * lunge are fair (a warden who takes `REACTION` to see the warning and then walks straight out
 * at the slowest speed is clear), they hurt a warden who stays, and each names its maker.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GEAR } from '../content/gear';
import { NIGHT_STAGES } from '../content/night';
import { PRACTICE } from './director';
import { KNIGHT, REACTION } from './elites';
import { K_BRUTE, K_SHAMBLER, PHASE_ACTIVE } from './enemies';
import { EARTH, Hazards, STONE } from './hazards';
import { createSim } from './run';
import type { HurtAttack, RunInput, Telegraph } from './types';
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
const slowest = HERO.speed * (GEAR['pallbearers-tread'].mods.moveSpeed ?? 1);

/** An empty yard at `time` with a Brute `dist` metres up it (held still) and a hazard rule. */
function yard(time: number, o: { brute?: number; pinned?: boolean } = {}) {
  const sim = createSim({
    seed: 'hazard',
    classId: 'warden',
    practice: {
      skills: [],
      keepsakes: [],
      gear: { [GEAR['pallbearers-tread'].slot]: 'pallbearers-tread' },
      rites: [],
    },
  });
  const w = sim.w;
  w.time = time;
  const en = w.en;
  let id = 0;
  if (o.brute) {
    const i = en.spawn(K_BRUTE, 0, o.brute, 1, 1);
    en.hpMax[i] = 1e6;
    en.hp[i] = 1e6;
    en.view.phase[i] = PHASE_ACTIVE;
    en.speed[i] = 0;
    id = en.view.id[i]!;
    if (o.pinned) w.pin(i, 60, 'coffin-nails');
  }
  const hz = new Hazards(w);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const hits: HurtAttack[] = [];
  const hurt0 = w.hurt.bind(w);
  w.hurt = (...a: Parameters<typeof w.hurt>) => {
    const got = hurt0(...a);
    if (got > 0 && (a[5] === 'stone' || a[5] === 'earth')) hits.push(a[5]);
    return got;
  };
  let seen: Telegraph | null = null;
  /** Steps until a warning of `kind` shows (or `limit` seconds), then `after` more seconds. */
  const go = (kind: Telegraph['kind'], limit: number, after: number, flee: boolean) => {
    for (let f = 0; f < limit * 60 && !seen; f++) {
      sim.run.step(input, DT);
      hz.step(DT, true, 1);
      seen = w.telegraphs.find((t) => t.kind === kind) ?? null;
    }
    expect(seen, `a ${kind} warning`).not.toBeNull();
    const tel = seen!;
    const cx = tel.x;
    const cz = tel.z;
    for (let f = 0; f < after * 60; f++) {
      if (flee && f * DT >= REACTION) {
        // Straight out of the circle, away from its middle.
        const dx = w.hero.x - cx;
        const dz = w.hero.z - cz;
        const d = Math.hypot(dx, dz);
        input.moveX = d > 0.01 ? dx / d : 1;
        input.moveZ = d > 0.01 ? dz / d : 0;
      }
      sim.run.step(input, DT);
      hz.step(DT, true, 1);
    }
    return tel;
  };
  return { sim, w, go, hits, id, input, hz };
}

describe('the thrown headstone', () => {
  it('leaves the slowest warden room to walk out of the circle after seeing it', () => {
    expect((STONE.time - REACTION) * slowest).toBeGreaterThan(STONE.r + HERO.r);
    const y = yard(420, { brute: 8 });
    const tel = y.go('stone', 20, STONE.time + 0.2, true);
    expect(y.hits, `landed ${tel.x}, ${tel.z}; warden ${y.w.hero.x}, ${y.w.hero.z}`).toEqual([]);
  });

  it('lands on a warden who stays, and names the Brute', () => {
    const y = yard(420, { brute: 8 });
    const tel = y.go('stone', 20, STONE.time + 0.2, false);
    // It came from the Brute's hands, up the yard.
    expect(tel.len).toBeGreaterThan(STONE.near - 0.5);
    expect(y.hits).toContain('stone');
    expect(y.w.lastHurtAttack).toBe('stone');
    expect(y.w.lastHurtBy).toBe('brute');
  });

  it('is thrown by a Pinned Brute too: being held does not stop its arms', () => {
    const y = yard(420, { brute: 8, pinned: true });
    y.go('stone', 20, STONE.time + 0.2, false);
    expect(y.hits).toContain('stone');
  });

  it('is never thrown at a warden boxed in with no way out (w13)', () => {
    // The same yard with the way open: a stone comes.
    const open = yard(420, { brute: 8 });
    let thrown = false;
    for (let f = 0; f < 20 * 60 && !thrown; f++) {
      open.sim.run.step(open.input, DT);
      open.hz.step(DT, true, 1);
      thrown = open.w.telegraphs.some((t) => t.kind === 'stone');
    }
    expect(thrown).toBe(true);
    const y = yard(420, { brute: 8 });
    const en = y.w.en;
    // A ring of the dead held still around him: every way out is shut.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const i = en.spawn(K_SHAMBLER, Math.sin(a) * 1.4, Math.cos(a) * 1.4, 1, 1);
      en.hpMax[i] = 1e6;
      en.hp[i] = 1e6;
      en.view.phase[i] = PHASE_ACTIVE;
      en.speed[i] = 0;
    }
    y.w.hero.hpMax = 1e9;
    y.w.hero.hp = 1e9;
    for (let f = 0; f < 20 * 60; f++) {
      y.sim.run.step(y.input, DT);
      y.hz.step(DT, true, 1);
      expect(y.w.telegraphs.some((t) => t.kind === 'stone')).toBe(false);
    }
  });

  it('needs a Brute in sight, and none come before minute six', () => {
    for (let m = 0; m < 5; m++) expect(NIGHT_STAGES[m]!.stones).toBe(0);
    const y = yard(420, {});
    for (let f = 0; f < 20 * 60; f++) {
      y.sim.run.step(y.input, DT);
    }
    expect(y.w.telegraphs.some((t) => t.kind === 'stone')).toBe(false);
  });
});

describe('the grasping earth', () => {
  it('leaves the slowest warden room to step off the ring after seeing it', () => {
    expect((EARTH.windup - REACTION) * slowest).toBeGreaterThan(EARTH.r + HERO.r);
    const y = yard(480);
    y.go('earth', 20, EARTH.windup + 0.2, true);
    expect(y.hits).toEqual([]);
  });

  it('hurts and holds fast a warden who stays, and names the buried dead', () => {
    const y = yard(480);
    y.go('earth', 20, EARTH.windup + 0.05, false);
    expect(y.hits).toContain('earth');
    expect(y.w.hero.rootT).toBeGreaterThan(0);
    expect(y.w.lastHurtAttack).toBe('earth');
    // Held: the stick does nothing until it lets go.
    const x0 = y.w.hero.x;
    y.input.moveX = 1;
    y.sim.run.step(y.input, DT);
    expect(Math.abs(y.w.hero.x - x0)).toBeLessThan(1e-6);
  });

  it('opens from minute seven and comes more often toward dawn', () => {
    for (let m = 0; m < 6; m++) expect(NIGHT_STAGES[m]!.earth).toBe(0);
    for (let m = 7; m < 10; m++) {
      expect(NIGHT_STAGES[m]!.earth).toBeGreaterThan(NIGHT_STAGES[m - 1]!.earth);
      expect(NIGHT_STAGES[m]!.stones).toBeGreaterThan(NIGHT_STAGES[m - 1]!.stones);
    }
  });
});

describe("the Grave Knight's lunge", () => {
  it('leaves the slowest warden room to step out of the lane after seeing it', () => {
    expect((KNIGHT.lungeWindup - REACTION) * slowest).toBeGreaterThan(
      KNIGHT.lungeHalfWidth + HERO.r,
    );
    // It reaches past where the cleave stops: kiting out of reach is not enough.
    expect(KNIGHT.lungeFrom).toBeLessThanOrEqual(KNIGHT.reach + 1);
    expect(KNIGHT.lungeTo).toBeGreaterThan(2 * KNIGHT.reach);
  });
});
