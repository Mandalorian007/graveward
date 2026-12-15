/**
 * The classes. The Warden's night must be the night it was before there was a second class; the
 * Lamplighter's and the Ossuarist's differ only by what `content/classes.ts` says of them.
 */
import { describe, expect, it } from 'vitest';
import { CLASS_ORDER, CLASSES, isClassId } from '../content/classes';
import { SKILLS } from '../content/skills';
import { botChoice, botInput } from './bot';
import { createRun, createSim } from './run';
import type { ClassId, RunInput } from './types';
import { HERO } from './world';

const DT = 1 / 60;

/** Plays `seconds` of a bot's night and folds where the hero was each second into one number. */
function digest(classId: ClassId, seed: number, seconds: number): number {
  const run = createRun({ seed, classId });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  let trace = 0;
  for (let s = 0; s < seconds * 60; ) {
    if (run.pending) {
      const c = botChoice(run);
      if (run.pending.kind === 'ended' || !c) break;
      run.choose(c);
      continue;
    }
    botInput(run, input);
    run.step(input, DT);
    s++;
    if (s % 60 === 0) {
      const h = run.view.hero;
      trace =
        (trace * 31 + Math.round(h.x * 100) + Math.round(h.z * 100) + Math.round(h.hp * 10)) | 0;
    }
  }
  return trace;
}

describe('the Warden', () => {
  it('is the class he always was', () => {
    const c = CLASSES.warden;
    expect(c.life).toBe(HERO.life);
    expect(c.speed).toBe(HERO.speed);
    expect(c.lantern).toBeNull();
    expect(c.starters).toEqual(['gravediggers-arc', 'coffin-nails', 'hearse-wheel']);
    expect(c.school).toBe('iron');
  });

  it('plays a seeded night the same way every time, and not the way she does', () => {
    // The Warden's night was checked step for step against the commit before the classes were
    // data (docs/workstreams/rules.md, Wave 4: the Lamplighter). A recorded digest would break
    // on every pacing change, so the test holds what lasts: determinism and the class seam.
    const a = digest('warden', 1, 120);
    expect(digest('warden', 1, 120)).toBe(a);
    expect(digest('lamplighter', 1, 120)).not.toBe(a);
  });
});

describe('the Lamplighter', () => {
  const cls = CLASSES.lamplighter;

  it('starts every night with a Candle skill that exists, and never with Guard', () => {
    expect(cls.starters.length).toBeGreaterThan(0);
    for (const id of cls.starters) expect(SKILLS[id]?.school).toBe('candle');
    for (let seed = 1; seed <= 12; seed++) {
      const run = createRun({ seed, classId: 'lamplighter' });
      expect(run.build.classId).toBe('lamplighter');
      expect(run.build.skills).toHaveLength(1);
      expect(cls.starters).toContain(run.build.skills[0]?.id);
      expect(run.view.hero.guard01).toBe(0);
    }
  });

  it('has less life and more speed than the Warden', () => {
    expect(cls.life).toBeLessThan(CLASSES.warden.life);
    expect(cls.speed).toBeGreaterThan(CLASSES.warden.speed);
    const { run, w } = createSim({ seed: 3, classId: 'lamplighter' });
    expect(run.view.hero.hpMax).toBe(cls.life);
    expect(run.hud().hpMax).toBe(cls.life);
    expect(w.cls).toBe(cls);
  });

  it('walks at her own speed', () => {
    const far = (classId: ClassId): number => {
      const { run } = createSim({ seed: 5, classId, practice: { skills: [] } });
      while (run.pending && run.pending.kind !== 'ended') {
        const c = botChoice(run);
        if (!c) break;
        run.choose(c);
      }
      const x0 = run.view.hero.x;
      for (let i = 0; i < 30; i++) run.step({ moveX: 1, moveZ: 0 }, DT);
      return run.view.hero.x - x0;
    };
    expect(far('lamplighter') / far('warden')).toBeCloseTo(cls.speed / CLASSES.warden.speed, 2);
  });

  it('slows the dead inside her lantern light, and only those', () => {
    const lantern = cls.lantern;
    if (!lantern) throw new Error('the Lamplighter has a lantern');
    const walked = (classId: ClassId, dist: number): number => {
      const { run, w } = createSim({ seed: 7, classId, practice: { skills: [] } });
      const i = w.en.spawn(0, w.hero.x + dist, w.hero.z, 1, 0);
      w.en.view.phase[i] = 1;
      w.en.view.phaseT[i] = 9;
      const x0 = w.en.view.x[i] ?? 0;
      for (let s = 0; s < 12; s++) run.step({ moveX: 0, moveZ: 0 }, DT);
      return Math.abs((w.en.view.x[i] ?? 0) - x0);
    };
    const inside = lantern.reach - 0.6;
    const outside = lantern.reach + 3;
    expect(walked('lamplighter', inside) / walked('warden', inside)).toBeCloseTo(
      1 - lantern.slow,
      1,
    );
    expect(walked('lamplighter', outside)).toBeCloseTo(walked('warden', outside), 5);
  });

  it('is mended by candlelight she stands in, and the Warden is not', () => {
    const lantern = cls.lantern;
    if (!lantern) throw new Error('the Lamplighter has a lantern');
    const mended = (classId: ClassId, candle = true): number => {
      const { run, w } = createSim({ seed: 9, classId, practice: { skills: [] } });
      run.step({ moveX: 0, moveZ: 0 }, DT);
      w.hero.hp = 40;
      if (candle) w.ground.add('candle', w.hero.x, w.hero.z, 3, 10, 'candlelight', 'vigil-candles');
      for (let s = 0; s < 120; s++) run.step({ moveX: 0, moveZ: 0 }, DT);
      return w.hero.hp - 40;
    };
    // What mends them both (the slow mending every warden has) is not the lantern's doing. That
    // mending slows as life fills, so the lantern's share comes out a little under its full rate.
    const lit = mended('lamplighter') - mended('lamplighter', false);
    expect(lit).toBeLessThanOrEqual(lantern.mend * 2 + 1e-6);
    expect(lit).toBeGreaterThan(lantern.mend * 2 * 0.9);
    expect(mended('warden')).toBeCloseTo(mended('warden', false), 5);
  });
});

describe('the Ossuarist', () => {
  const cls = CLASSES.ossuarist;
  const keeper = cls.gravekeeper;

  it('starts every night with a Bone skill that exists, and never with Guard', () => {
    expect(cls.school).toBe('bone');
    expect(cls.lantern).toBeNull();
    expect(cls.starters.length).toBeGreaterThan(0);
    for (const id of cls.starters) expect(SKILLS[id]?.school).toBe('bone');
    for (let seed = 1; seed <= 12; seed++) {
      const run = createRun({ seed, classId: 'ossuarist' });
      expect(run.build.classId).toBe('ossuarist');
      expect(run.build.skills).toHaveLength(1);
      expect(cls.starters).toContain(run.build.skills[0]?.id);
      expect(run.view.hero.guard01).toBe(0);
    }
  });

  it('has more life and less speed than the Warden, and walks at his own speed', () => {
    expect(cls.life).toBeGreaterThan(CLASSES.warden.life);
    expect(cls.speed).toBeLessThan(CLASSES.warden.speed);
    const { run } = createSim({ seed: 3, classId: 'ossuarist' });
    expect(run.view.hero.hpMax).toBe(cls.life);
    const far = (classId: ClassId): number => {
      const sim = createSim({ seed: 5, classId, practice: { skills: [] } });
      const x0 = sim.run.view.hero.x;
      for (let i = 0; i < 30; i++) sim.run.step({ moveX: 1, moveZ: 0 }, DT);
      return sim.run.view.hero.x - x0;
    };
    expect(far('ossuarist') / far('warden')).toBeCloseTo(cls.speed / CLASSES.warden.speed, 2);
  });

  it('buries every third of the dead to fall inside his ring, and none outside it', () => {
    if (!keeper) throw new Error('the Ossuarist keeps graves');
    const graves = (classId: ClassId, dist: number, deaths: number): number => {
      const { w } = createSim({ seed: 7, classId, practice: { skills: [] } });
      const before = w.ground.count('grave');
      for (let d = 0; d < deaths; d++) {
        const i = w.en.spawn(0, w.hero.x + dist, w.hero.z + d * 0.1, 1, 0);
        w.en.view.phase[i] = 1;
        w.kill(i);
      }
      return w.ground.count('grave') - before;
    };
    const inside = keeper.reach - 0.5;
    expect(graves('ossuarist', inside, keeper.every - 1)).toBe(0);
    expect(graves('ossuarist', inside, keeper.every)).toBe(1);
    expect(graves('ossuarist', inside, keeper.every * 3)).toBe(3);
    expect(graves('ossuarist', keeper.reach + 2, keeper.every * 3)).toBe(0);
    expect(graves('warden', inside, keeper.every * 3)).toBe(0);
  });

  it('is mended by a fresh grave he stands on, and the Warden is not', () => {
    if (!keeper) throw new Error('the Ossuarist keeps graves');
    const mended = (classId: ClassId, grave = true, off = 0): number => {
      const { run, w } = createSim({ seed: 9, classId, practice: { skills: [] } });
      run.step({ moveX: 0, moveZ: 0 }, DT);
      w.hero.hp = 40;
      if (grave) w.addGrave(w.hero.x + off, w.hero.z, null);
      for (let s = 0; s < 120; s++) run.step({ moveX: 0, moveZ: 0 }, DT);
      return w.hero.hp - 40;
    };
    // As with her lantern: the slow mending every class has is not the grave's doing.
    const kept = mended('ossuarist') - mended('ossuarist', false);
    expect(kept).toBeLessThanOrEqual(keeper.mend * 2 + 1e-6);
    expect(kept).toBeGreaterThan(keeper.mend * 2 * 0.9);
    expect(mended('ossuarist', true, 4)).toBeCloseTo(mended('ossuarist', false), 5);
    expect(mended('warden')).toBeCloseTo(mended('warden', false), 5);
  });

  it('plays a seeded night of his own', () => {
    expect(digest('ossuarist', 1, 120)).toBe(digest('ossuarist', 1, 120));
    expect(digest('ossuarist', 1, 120)).not.toBe(digest('warden', 1, 120));
  });
});

describe('class data', () => {
  it('lists every class once, in the order the choice shows them', () => {
    expect([...CLASS_ORDER].sort()).toEqual(Object.keys(CLASSES).sort());
    expect(CLASS_ORDER[0]).toBe('warden');
    for (const id of CLASS_ORDER) expect(CLASSES[id].id).toBe(id);
  });

  it('knows a class id from anything else a save might hold', () => {
    expect(isClassId('lamplighter')).toBe(true);
    expect(isClassId('warden')).toBe(true);
    expect(isClassId('ossuarist')).toBe(true);
    expect(isClassId('wizard')).toBe(false);
    expect(isClassId(undefined)).toBe(false);
  });

  it('says each class in plain short words', () => {
    for (const id of CLASS_ORDER) {
      const c = CLASSES[id];
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.feel.length).toBeLessThanOrEqual(90);
      expect(c.passive.text.length).toBeLessThanOrEqual(110);
    }
  });
});

describe("the Ossuary's first skill and the class's own", () => {
  const skills = (
    classId: ClassId,
    startSkill: 'coffin-nails' | 'vigil-candles' | 'grasping-plot',
  ) => createSim({ seed: 4, classId, unlocks: { startSkill } }).w.build.skills.map((s) => s.id);

  it('an Iron skill chosen for the Warden leaves the Lamplighter her Candle starter', () => {
    const got = skills('lamplighter', 'coffin-nails');
    expect(got).toHaveLength(1);
    expect(SKILLS[got[0]!].school).toBe('candle');
  });

  it("a Candle skill takes the place of her starter, and any choice takes the Warden's", () => {
    expect(skills('lamplighter', 'vigil-candles')).toEqual(['vigil-candles']);
    expect(skills('warden', 'vigil-candles')).toEqual(['vigil-candles']);
    expect(skills('warden', 'coffin-nails')).toEqual(['coffin-nails']);
  });

  it('a Bone skill takes the place of his starter; another school leaves him his own', () => {
    expect(skills('ossuarist', 'grasping-plot')).toEqual(['grasping-plot']);
    const got = skills('ossuarist', 'vigil-candles');
    expect(got).toHaveLength(1);
    expect(SKILLS[got[0]!].school).toBe('bone');
    expect(skills('lamplighter', 'grasping-plot')).not.toEqual(['grasping-plot']);
  });
});
