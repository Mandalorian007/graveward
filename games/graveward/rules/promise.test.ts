/**
 * Card text is a promise. This file walks every line of copy a player can be dealt (each skill's
 * blurb, ranks 2 to 5, Oath, Awakened Oath and use lines; each keepsake rank; each piece of gear;
 * each rite) and checks two things: the words are still the words this test was written against,
 * and the sim does what they say, measured on still targets in an empty yard.
 *
 * If you change a card's words, the `says` here fails until you have read the check under it. If
 * you add a card, the completeness test fails until it has a promise.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cardText, keepsakeChainLine, unionText } from '../content/cards';
import { GEAR, GEAR_IDS } from '../content/gear';
import { KEEPSAKES } from '../content/keepsakes';
import { RITES } from '../content/rites';
import { SKILLS } from '../content/skills';
import { botChoice, botInput } from './bot';
import { skillSlotsUsed } from './build';
import { PRACTICE } from './director';
import { K_KNIGHT, K_SHAMBLER, PHASE_ACTIVE } from './enemies';
import { createSim } from './run';
import { ARC as ARC_TUNE } from './skills/arc';
import { NAILS as NAILS_TUNE } from './skills/nails';
import { WHEEL as WHEEL_TUNE } from './skills/wheel';
import type {
  BuildState,
  Card,
  GearId,
  HurtAttack,
  KeepsakeId,
  OwnedSkill,
  RiteId,
  RunEvent,
  RunInput,
  SkillId,
} from './types';
import { STATE_BIT } from './types';
import { HEAVY_BLOW } from './world';

let crowd = 0;
beforeAll(() => {
  crowd = PRACTICE.crowd;
  PRACTICE.crowd = 0;
});
afterAll(() => {
  PRACTICE.crowd = crowd;
});

// ------------------------------------------------------------------- lab ----

type Timed = RunEvent & { at: number };
type Hit = Extract<RunEvent, { type: 'hit' }> & { at: number };

interface LabBuild {
  skills: OwnedSkill[];
  keepsakes?: { id: KeepsakeId; rank: number }[];
  gear?: GearId[];
  rites?: RiteId[];
}

function own(id: SkillId, rank = 1, oath: OwnedSkill['oath'] = null): OwnedSkill {
  return { id, rank, oath, endless: 0 };
}

/** An empty practice yard with this build, where the test stands the dead up by hand. */
class Lab {
  readonly sim: ReturnType<typeof createSim>;
  readonly events: Timed[] = [];
  readonly input: RunInput = { moveX: 0, moveZ: 0 };
  /** Every actor id ever seen, by part, and the largest scale seen per part. */
  readonly parts = new Map<string, Set<number>>();
  readonly scale = new Map<string, number>();
  private readonly anchors: { id: number; x: number; z: number }[] = [];
  private readonly buf: RunEvent[] = [];

  constructor(b: LabBuild) {
    const gear: BuildState['gear'] = {};
    for (const id of b.gear ?? []) gear[GEAR[id as keyof typeof GEAR].slot] = id;
    this.sim = createSim({
      seed: 'promise',
      classId: 'warden',
      practice: { skills: b.skills, keepsakes: b.keepsakes ?? [], gear, rites: b.rites ?? [] },
    });
  }

  get w() {
    return this.sim.w;
  }

  get time(): number {
    return this.sim.w.time;
  }

  /**
   * One of the dead, standing still and awake, with life to spare. It is held in place against
   * knocks unless `loose`.
   */
  dummy(
    x: number,
    z: number,
    o: { kind?: number; hp?: number; hp01?: number; loose?: boolean } = {},
  ): number {
    const en = this.w.en;
    const i = en.spawn(o.kind ?? K_SHAMBLER, x, z, 1, 0);
    const hp = o.hp ?? 1e5;
    en.hpMax[i] = hp;
    en.hp[i] = hp * (o.hp01 ?? 1);
    en.view.hp01[i] = o.hp01 ?? 1;
    en.speed[i] = 0;
    en.view.phase[i] = PHASE_ACTIVE;
    const id = en.view.id[i]!;
    if (!o.loose) this.anchors.push({ id, x, z });
    return id;
  }

  /** A ring of still dead around the hero, where the coffins come down. */
  ring(radius = 3.2, n = 12): number[] {
    const ids: number[] = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      ids.push(this.dummy(Math.sin(a) * radius, Math.cos(a) * radius));
    }
    return ids;
  }

  idx(id: number): number {
    return this.w.en.find(id);
  }

  alive(id: number): boolean {
    const i = this.idx(id);
    return i >= 0 && this.w.en.alive(i);
  }

  /** Life lost so far (exact, where hit events are rounded). */
  lost(id: number): number {
    const i = this.idx(id);
    return this.w.en.hpMax[i]! * (this.hp01At.get(id) ?? 1) - this.w.en.hp[i]!;
  }

  private readonly hp01At = new Map<number, number>();

  pos(id: number): { x: number; z: number } {
    const i = this.idx(id);
    return { x: this.w.en.view.x[i]!, z: this.w.en.view.z[i]! };
  }

  pin(id: number): void {
    const i = this.idx(id);
    if (i >= 0) this.w.pin(i, 30, 'coffin-nails');
  }

  named(id: number): boolean {
    const i = this.idx(id);
    return i >= 0 && (this.w.en.view.states[i]! & STATE_BIT.named) !== 0;
  }

  /** The hero takes a blow from this enemy. Returns the life it cost. */
  hurt(from: number, amount: number, knock = 0, attack: HurtAttack = 'touch'): number {
    const i = this.idx(from);
    const p = this.pos(from);
    return this.w.hurt(amount, p.x, p.z, knock, i, attack);
  }

  go(seconds: number, each?: () => void): this {
    const run = this.sim.run;
    const w = this.w;
    const steps = Math.round(seconds * 60);
    for (let s = 0; s < steps; s++) {
      // A reliquary cannot be turned down: take a piece, then put the build back as the test
      // set it, so loot never changes what is being measured.
      while (run.pending?.kind === 'reliquary') {
        const gear = { ...run.build.gear };
        const rerolls = run.build.rerolls;
        run.choose({ kind: 'gear', gearId: run.pending.items[0]! });
        run.build.gear = gear;
        run.build.rerolls = rerolls;
        this.sim.rebuild();
      }
      each?.();
      for (const a of this.anchors) {
        const i = w.en.find(a.id);
        if (i < 0) continue;
        w.en.view.x[i] = a.x;
        w.en.view.z[i] = a.z;
        w.en.kx[i] = 0;
        w.en.kz[i] = 0;
      }
      run.step(this.input, 1 / 60);
      run.drainEvents(this.buf);
      for (const e of this.buf) this.events.push({ ...e, at: w.time });
      for (const a of run.view.actors) {
        let set = this.parts.get(a.part);
        if (!set) {
          set = new Set();
          this.parts.set(a.part, set);
        }
        set.add(a.id);
        this.scale.set(a.part, Math.max(this.scale.get(a.part) ?? 0, a.scale));
      }
    }
    return this;
  }

  count(part: string): number {
    return this.parts.get(part)?.size ?? 0;
  }

  hits(id: number, skill?: SkillId): Hit[] {
    return this.events.filter(
      (e): e is Hit => e.type === 'hit' && e.enemyId === id && (!skill || e.skill === skill),
    );
  }

  casts(skill: SkillId): Timed[] {
    return this.events.filter((e) => e.type === 'cast' && e.skill === skill);
  }

  chained(id: string): boolean {
    return this.events.some((e) => e.type === 'chain' && e.chainId === id);
  }

  pinnedEver(id: number): boolean {
    return this.events.some((e) => e.type === 'state' && e.state === 'pinned' && e.enemyId === id);
  }

  ground(kind: string) {
    return this.w.ground.live.filter((g) => g.kind === kind);
  }
}

function lab(skills: OwnedSkill[], rest: Omit<LabBuild, 'skills'> = {}): Lab {
  return new Lab({ skills, ...rest });
}

/** `a` is `b` within a few percent. */
function near(a: number, b: number, tol = 0.04): void {
  expect(a).toBeGreaterThan(b * (1 - tol));
  expect(a).toBeLessThan(b * (1 + tol));
}

/** Life one still target at (x, z) loses to this build in `seconds`. */
function lostTo(skills: OwnedSkill[], x: number, z: number, seconds: number, rest = {}): number {
  const l = lab(skills, rest);
  const d = l.dummy(x, z);
  l.go(seconds);
  return l.lost(d);
}

/** Seconds between a skill's casts. */
function castGap(l: Lab, skill: SkillId): number {
  const c = l.casts(skill);
  expect(c.length).toBeGreaterThan(2);
  return (c[c.length - 1]!.at - c[0]!.at) / (c.length - 1);
}

const ARC: SkillId = 'gravediggers-arc';
const NAILS: SkillId = 'coffin-nails';
const WHEEL: SkillId = 'hearse-wheel';
const CANDLES: SkillId = 'vigil-candles';
const BELL: SkillId = 'passing-bell';
const WORDS: SkillId = 'last-words';
const PALL: SkillId = 'pallbearers';
const PLOT: SkillId = 'grasping-plot';
const RAVENS: SkillId = 'murder-of-ravens';
const MARCH: SkillId = 'funeral-march';
const CHOIR: SkillId = 'ossuary-choir';

interface Promise_ {
  says: string;
  holds: () => void;
}

const P: Record<string, Promise_> = {};

// ------------------------------------------------------- Gravedigger's Arc ----

/** One swing's damage to a target in front. */
const arcSwing = (rank: number, rest = {}) => lostTo([own(ARC, rank)], 0, 1.6, 0.6, rest);

/** Does the Arc at this rank reach a target at (x, z), while aiming at one in front? */
function arcReaches(rank: number, x: number, z: number, rest = {}): boolean {
  const l = lab([own(ARC, rank)], rest);
  l.dummy(0, 1.6);
  const d = l.dummy(x, z);
  l.go(1.2);
  return l.hits(d, ARC).length > 0;
}

/** The fresh grave the Arc leaves when it kills. */
function arcGrave(rank: number, rest = {}) {
  const l = lab([own(ARC, rank)], rest);
  l.dummy(0, 1.6, { hp: 1 });
  l.go(0.6);
  const graves = l.ground('grave');
  expect(graves.length).toBe(1);
  return graves[0]!;
}

P['skill:gravediggers-arc:blurb'] = {
  says: 'A wide spade swing. Everything it kills is buried, leaving a fresh grave.',
  holds: () => {
    const g = arcGrave(1);
    expect(g.state).toBe('grave');
    near(Math.hypot(g.x, g.z - 1.6) + 1, 1, 0.3);
    // Wide: it catches a target 45 degrees off the one it aims at.
    expect(arcReaches(1, Math.sin(0.78) * 2.4, Math.cos(0.78) * 2.4)).toBe(true);
  },
};
P['skill:gravediggers-arc:rank2'] = {
  says: '40% more damage',
  holds: () => near(arcSwing(2) / arcSwing(1), 1.4),
};
P['skill:gravediggers-arc:rank3'] = {
  says: 'Sweeps a full half-circle',
  holds: () => {
    const x = Math.sin(1.4) * 2.2;
    const z = Math.cos(1.4) * 2.2;
    expect(arcReaches(2, x, z)).toBe(false);
    expect(arcReaches(3, x, z)).toBe(true);
    expect(arcReaches(3, 0, -2.4)).toBe(false);
  },
};
P['skill:gravediggers-arc:rank4'] = {
  says: '40% more damage, and graves last longer',
  holds: () => {
    near(arcSwing(4) / arcSwing(3), 1.4);
    expect(arcGrave(4).life).toBeGreaterThan(arcGrave(3).life * 1.5);
  },
};
P['skill:gravediggers-arc:rank5'] = {
  says: 'A second swing behind you',
  holds: () => {
    expect(arcReaches(4, 0, -2.4)).toBe(false);
    expect(arcReaches(5, 0, -2.4)).toBe(true);
  },
};
P['skill:gravediggers-arc:oath'] = {
  says: 'Fresh graves pull nearby dead toward them.',
  holds: () => {
    const drift = (oath: OwnedSkill['oath']) => {
      const l = lab([own(ARC, oath ? 6 : 5, oath)]);
      l.dummy(0, 1.6, { hp: 1 });
      const by = l.dummy(0, 4.8, { loose: true });
      l.go(1.5);
      return 4.8 - l.pos(by).z;
    };
    expect(drift(null)).toBeLessThan(0.05);
    expect(drift('oath')).toBeGreaterThan(0.5);
  },
};
P['skill:gravediggers-arc:awakened'] = {
  says: 'The swing opens a trench that swallows weakened enemies.',
  holds: () => {
    const swallowed = (oath: OwnedSkill['oath'], hp01: number) => {
      const l = lab([own(ARC, 6, oath)]);
      const d = l.dummy(0, 1.6, { hp01 });
      l.go(1.5);
      if (oath === 'awakened') expect(l.ground('trench').length).toBeGreaterThan(0);
      return !l.alive(d);
    };
    expect(swallowed('awakened', 0.3)).toBe(true);
    expect(swallowed('awakened', 0.6)).toBe(false);
    expect(swallowed('oath', 0.3)).toBe(false);
  },
};

// ------------------------------------------------------------ Coffin Nails ----

const nailHit = (rank: number) => {
  const l = lab([own(NAILS, rank)]);
  const d = l.dummy(0, 10);
  l.go(1.2);
  return l.hits(d, NAILS)[0]!.amount;
};

/** Nails thrown in the first cast. */
function nailsThrown(rank: number, rest = {}): number {
  const l = lab([own(NAILS, rank)], rest);
  l.dummy(0, 10);
  l.go(0.7);
  expect(l.casts(NAILS).length).toBe(1);
  return l.count('nail');
}

function nailPin(rank: number): number {
  const l = lab([own(NAILS, rank)]);
  const d = l.dummy(0, 10);
  let longest = 0;
  l.go(1.2, () => {
    longest = Math.max(longest, l.w.en.pinT[l.idx(d)]!);
  });
  return longest;
}

P['skill:coffin-nails:blurb'] = {
  says: 'A fan of long nails that pin the dead where they stand.',
  holds: () => {
    expect(nailsThrown(1)).toBe(3);
    const l = lab([own(NAILS)]);
    const d = l.dummy(0, 6);
    l.go(1);
    expect(l.pinnedEver(d)).toBe(true);
    near(nailPin(1), 1.3, 0.05);
  },
};
P['skill:coffin-nails:rank2'] = {
  says: '40% more damage',
  holds: () => near(nailHit(2) / nailHit(1), 1.4, 0.07),
};
P['skill:coffin-nails:rank3'] = {
  says: 'Five nails in the fan instead of three',
  holds: () => {
    expect(nailsThrown(2)).toBe(3);
    expect(nailsThrown(3)).toBe(5);
  },
};
P['skill:coffin-nails:rank4'] = {
  says: '40% more damage, and pins hold a second longer',
  holds: () => {
    near(nailHit(4) / nailHit(3), 1.4, 0.07);
    near(nailPin(4) - nailPin(3), 1, 0.05);
  },
};
P['skill:coffin-nails:rank5'] = {
  says: 'Nails pass through the first enemy and pin the one behind it too',
  holds: () => {
    const behind = (rank: number) => {
      const l = lab([own(NAILS, rank)]);
      const a = l.dummy(0, 3);
      const b = l.dummy(0, 3.9);
      l.go(0.9);
      expect(l.pinnedEver(a)).toBe(true);
      return l.pinnedEver(b);
    };
    expect(behind(4)).toBe(false);
    expect(behind(5)).toBe(true);
  },
};
P['skill:coffin-nails:oath'] = {
  says: 'A pinned enemy that dies bursts into three nails that pin its neighbours.',
  holds: () => {
    const burst = (oath: OwnedSkill['oath']) => {
      const l = lab([own(NAILS, oath ? 6 : 5, oath)]);
      // Two nails' worth of life at this rank: pinned by the first, killed by the second.
      const a = l.dummy(0, 3, { hp: Math.round(NAILS_TUNE.damage * 1.4 * 1.4 * 1.5) });
      // Three neighbours well outside the fan.
      const n = [l.dummy(3, 3), l.dummy(-3, 3), l.dummy(3.2, 1.2)];
      l.go(1.15);
      expect(l.alive(a)).toBe(false);
      return { pinned: n.filter((id) => l.pinnedEver(id)).length, nails: l.count('nail') };
    };
    expect(burst(null)).toEqual({ pinned: 0, nails: 5 });
    expect(burst('oath')).toEqual({ pinned: 3, nails: 8 });
  },
};

// ------------------------------------------------------------ Hearse Wheel ----

const wheelHit = (rank: number) => {
  const l = lab([own(WHEEL, rank)]);
  const d = l.dummy(0, 4);
  l.go(1.6);
  return l.hits(d, WHEEL)[0]!.amount;
};

function wheelsRolled(rank: number, rest = {}): number {
  const l = lab([own(WHEEL, rank)], rest);
  l.dummy(0, 4);
  l.go(1.2);
  expect(l.casts(WHEEL).length).toBe(1);
  return l.count('wheel');
}

/** Does the first throw reach a target at (x, z), while aiming at one straight ahead? */
function wheelReaches(rank: number, x: number, z: number): boolean {
  const l = lab([own(WHEEL, rank)]);
  l.dummy(0, 3);
  const d = l.dummy(x, z);
  l.go(4);
  return l.hits(d, WHEEL).length > 0;
}

P['skill:hearse-wheel:blurb'] = {
  says: 'A burning wheel rolls out through the horde and comes back.',
  holds: () => {
    const l = lab([own(WHEEL)]);
    const d = l.dummy(0, 4);
    l.go(4);
    // One throw, two passes: out and back.
    expect(l.casts(WHEEL).length).toBe(1);
    expect(l.count('wheel')).toBe(1);
    expect(l.hits(d, WHEEL).length).toBe(2);
  },
};
P['skill:hearse-wheel:rank2'] = {
  says: '40% more damage',
  holds: () => near(wheelHit(2) / wheelHit(1), 1.4, 0.07),
};
P['skill:hearse-wheel:rank3'] = {
  says: 'A second wheel, rolling the other way',
  holds: () => {
    expect(wheelsRolled(2)).toBe(1);
    expect(wheelsRolled(3)).toBe(2);
    expect(wheelReaches(2, 0, -5)).toBe(false);
    expect(wheelReaches(3, 0, -5)).toBe(true);
  },
};
P['skill:hearse-wheel:rank4'] = {
  says: '40% more damage, and the wheel rolls 50% farther',
  holds: () => {
    near(wheelHit(4) / wheelHit(3), 1.4, 0.07);
    expect(wheelReaches(3, 0, 11.5)).toBe(false);
    expect(wheelReaches(4, 0, 11.5)).toBe(true);
    expect(wheelReaches(4, 0, 15.5)).toBe(false);
  },
};
P['skill:hearse-wheel:rank5'] = {
  says: 'Wheels are 50% bigger',
  holds: () => {
    expect(wheelReaches(4, 1.7, 5)).toBe(false);
    expect(wheelReaches(5, 1.7, 5)).toBe(true);
    expect(wheelReaches(5, 2.4, 5)).toBe(false);
  },
};
P['skill:hearse-wheel:use:pinned'] = {
  says: 'The wheel hits the Pinned three times as hard and breaks the pin.',
  holds: () => {
    const l = lab([own(WHEEL)]);
    const d = l.dummy(0, 4);
    l.pin(d);
    l.go(1.6);
    expect(l.hits(d, WHEEL)[0]!.amount).toBe(wheelHit(1) * 3);
    expect(l.w.en.pinT[l.idx(d)]).toBe(0);
    expect(l.w.en.view.states[l.idx(d)]! & STATE_BIT.pinned).toBe(0);
    expect(l.chained('nailed-and-broken')).toBe(true);
  },
};
P['skill:hearse-wheel:oath'] = {
  says: 'On the way back, the wheel leaps from pinned enemy to pinned enemy, up to six times.',
  holds: () => {
    const leaps = (oath: OwnedSkill['oath']) => {
      const l = lab([own(WHEEL, oath ? 6 : 5, oath)]);
      l.dummy(0, 3);
      // Eight pinned dead in a row leading away from where the wheel turns back.
      const pinned: number[] = [];
      for (let k = 0; k < 8; k++) pinned.push(l.dummy(5 + k * 2.5, 13.5));
      for (const id of pinned) l.pin(id);
      l.go(4.2);
      expect(l.casts(WHEEL).length).toBe(1);
      return pinned.filter((id) => l.hits(id, WHEEL).length > 0).length;
    };
    expect(leaps(null)).toBe(0);
    expect(leaps('oath')).toBe(6);
  },
};

// ----------------------------------------------------------- Vigil Candles ----

/** The first candle lit. */
function candle(rank: number, rest = {}) {
  const l = lab([own(CANDLES, rank)], rest);
  l.go(0.8);
  const c = l.ground('candle');
  expect(c.length).toBeGreaterThan(0);
  return { first: c[0]!, count: c.length };
}

P['skill:vigil-candles:blurb'] = {
  says: 'You leave lit candles behind you. Their light scorches the dead.',
  holds: () => {
    const l = lab([own(CANDLES)]);
    const d = l.dummy(1.5, 1.6);
    l.input.moveX = 1;
    l.go(0.8);
    const c = l.ground('candle')[0]!;
    expect(c.state).toBe('candlelight');
    // Behind you: where you were, not where you are.
    expect(c.x).toBeLessThan(l.w.hero.x - 0.5);
    l.input.moveX = 0;
    l.go(2);
    expect(l.hits(d, CANDLES).length).toBeGreaterThan(0);
  },
};
P['skill:vigil-candles:rank2'] = {
  says: 'Candles burn longer',
  holds: () => near(candle(2).first.life / candle(1).first.life, 1.5),
};
P['skill:vigil-candles:rank3'] = {
  says: '50% more scorch damage',
  holds: () =>
    near(lostTo([own(CANDLES, 3)], 0, 1.6, 2.9) / lostTo([own(CANDLES, 2)], 0, 1.6, 2.9), 1.5),
};
P['skill:vigil-candles:rank4'] = {
  says: 'Two candles at a time',
  holds: () => {
    expect(candle(3).count).toBe(1);
    expect(candle(4).count).toBe(2);
  },
};
P['skill:vigil-candles:rank5'] = {
  says: 'A wider pool of light',
  holds: () => near(candle(5).first.r / candle(4).first.r, 1.3),
};
P['skill:vigil-candles:use:grave'] = {
  says: 'A candle lights itself on every fresh grave you pass.',
  holds: () => {
    const l = lab([own(CANDLES)]);
    l.w.addGrave(2.5, 0);
    l.w.addGrave(-2, 1.5);
    l.w.addGrave(0, 9);
    l.go(0.4);
    const at = (x: number, z: number) =>
      l.ground('candle').some((c) => Math.hypot(c.x - x, c.z - z) < 0.01);
    expect(at(2.5, 0)).toBe(true);
    expect(at(-2, 1.5)).toBe(true);
    // Not one you have not passed.
    expect(at(0, 9)).toBe(false);
    expect(l.chained('a-light-for-the-dead')).toBe(true);
  },
};
P['skill:vigil-candles:oath'] = {
  says: 'Standing in candlelight heals you.',
  holds: () => {
    const life = (oath: OwnedSkill['oath'], walk: boolean) => {
      const l = lab([own(CANDLES, oath ? 6 : 5, oath)]);
      l.w.hero.hp = 40;
      if (walk) l.input.moveZ = 1;
      l.go(1);
      l.input.moveZ = 0;
      l.go(3);
      return l.w.hero.hp;
    };
    expect(life('oath', false)).toBeGreaterThan(life(null, false) + 5);
  },
};
P['skill:vigil-candles:awakened'] = {
  says: 'Flame arcs between candles, building walls of fire.',
  holds: () => {
    const walls = (oath: OwnedSkill['oath']) => {
      const l = lab([own(CANDLES, 6, oath)]);
      l.go(1.6);
      expect(l.ground('candle').length).toBe(2);
      return { l, walls: l.ground('fire-wall') };
    };
    expect(walls('oath').walls.length).toBe(0);
    const w = walls('awakened').walls;
    expect(w.length).toBeGreaterThan(0);
    expect(w[0]!.x2).toBeDefined();
  },
};

// ------------------------------------------------------------ Passing Bell ----

const tollHit = (rank: number) => lostTo([own(BELL, rank)], 0, 3, 2.2);

function tollReaches(rank: number, z: number): boolean {
  const l = lab([own(BELL, rank)]);
  const d = l.dummy(0, z);
  l.go(2.6);
  return l.hits(d, BELL).length > 0;
}

P['skill:passing-bell:blurb'] = {
  says: 'A toll that spreads outward and sets things off.',
  holds: () => {
    const l = lab([own(BELL)]);
    const a = l.dummy(0, 1.5);
    const b = l.dummy(0, 5);
    l.go(2.5);
    const ta = l.hits(a, BELL)[0]!.at;
    const tb = l.hits(b, BELL)[0]!.at;
    // It spreads: the far one is struck later, at the ring's pace.
    expect(tb - ta).toBeGreaterThan(0.15);
    expect(tb - ta).toBeLessThan(0.35);
    expect(l.count('ring')).toBe(1);
  },
};
P['skill:passing-bell:rank2'] = {
  says: '40% more damage',
  holds: () => near(tollHit(2) / tollHit(1), 1.4),
};
P['skill:passing-bell:rank3'] = {
  says: 'The toll spreads 50% farther',
  holds: () => {
    expect(tollReaches(2, 5.5)).toBe(true);
    expect(tollReaches(2, 7.5)).toBe(false);
    expect(tollReaches(3, 7.5)).toBe(true);
    expect(tollReaches(3, 9.2)).toBe(false);
  },
};
P['skill:passing-bell:rank4'] = {
  says: '40% more damage, and the toll stuns the dead for half a second',
  holds: () => {
    near(tollHit(4) / tollHit(3), 1.4);
    const stun = (rank: number) => {
      const l = lab([own(BELL, rank)]);
      const d = l.dummy(0, 3);
      let longest = 0;
      l.go(2.2, () => {
        longest = Math.max(longest, l.w.en.stunT[l.idx(d)]!);
      });
      return longest;
    };
    expect(stun(3)).toBe(0);
    near(stun(4), 0.5, 0.05);
  },
};
P['skill:passing-bell:rank5'] = {
  says: 'The toll knocks the dead back three steps',
  holds: () => {
    const pushed = (rank: number) => {
      const l = lab([own(BELL, rank)]);
      const d = l.dummy(0, 3, { loose: true });
      l.go(3.4);
      return l.pos(d).z - 3;
    };
    expect(pushed(4)).toBeLessThan(0.1);
    expect(pushed(5)).toBeGreaterThan(2.4);
    expect(pushed(5)).toBeLessThan(3.6);
  },
};
P['skill:passing-bell:use:candlelight'] = {
  says: 'The toll makes candlelight flare, scorching everything in it.',
  holds: () => {
    const flare = (withCandle: boolean) => {
      const l = lab(withCandle ? [own(BELL), own(CANDLES)] : [own(BELL)]);
      const inLight = l.dummy(0, 1.6);
      const outside = l.dummy(0, 4.5);
      l.go(2.2);
      return {
        chained: l.chained('toll-for-the-flame'),
        inLight: l.hits(inLight, BELL).length,
        outside: l.hits(outside, BELL).length,
      };
    };
    expect(flare(false)).toEqual({ chained: false, inLight: 1, outside: 1 });
    expect(flare(true)).toEqual({ chained: true, inLight: 2, outside: 1 });
  },
};
P['skill:passing-bell:use:named'] = {
  says: 'The toll rings again from where the Named stands.',
  holds: () => {
    const echo = (withWords: boolean) => {
      const l = lab(withWords ? [own(BELL), own(WORDS)] : [own(BELL)]);
      l.dummy(0, 5, { hp: 2e5 });
      // Out of the bell's reach from you, inside it from the Named.
      const far = l.dummy(0, 9.6);
      l.go(6.5);
      return {
        chained: l.chained('the-bell-knows-the-name'),
        far: l.hits(far, BELL).length,
        echoes: l.count('echo'),
      };
    };
    expect(echo(false)).toEqual({ chained: false, far: 0, echoes: 0 });
    expect(echo(true)).toEqual({ chained: true, far: 1, echoes: 1 });
  },
};
P['skill:passing-bell:oath'] = {
  says: 'Any enemy under 15% life when the toll reaches it dies outright. Elites and the Bell-Eater take a heavy blow instead.',
  holds: () => {
    const knell = (oath: OwnedSkill['oath']) => {
      const l = lab([own(BELL, oath ? 6 : 5, oath)]);
      const low = l.dummy(0, 3, { hp01: 0.1 });
      const high = l.dummy(0, -3, { hp01: 0.2 });
      const elite = l.dummy(3, 0, { kind: K_KNIGHT, hp01: 0.1 });
      l.go(2.2);
      const blow = Math.max(0, ...l.hits(elite, BELL).map((h) => h.amount));
      return { low: l.alive(low), high: l.alive(high), elite: l.alive(elite), blow };
    };
    const plain = knell(null);
    expect(plain.low).toBe(true);
    expect(plain.blow).toBeLessThan(HEAVY_BLOW);
    expect(knell('oath')).toEqual({ low: false, high: true, elite: true, blow: HEAVY_BLOW });
  },
};

// -------------------------------------------------------------- Last Words ----

const carve = (rank: number, rest = {}) => lostTo([own(WORDS, rank)], 0, 4, 2, rest);

/** How much harder a Named enemy is hit. */
function namedBonus(rank: number): number {
  const l = lab([own(WORDS, rank)]);
  const d = l.dummy(0, 4);
  l.go(2);
  expect(l.named(d)).toBe(true);
  const before = l.lost(d);
  l.w.hit(l.idx(d), 100, null);
  return (l.lost(d) - before) / 100;
}

P['skill:last-words:blurb'] = {
  says: 'Carves an epitaph on the strongest enemy nearby. That enemy is Named until it dies, and takes 25% more damage.',
  holds: () => {
    const l = lab([own(WORDS)]);
    const weak = l.dummy(0, 3);
    const strong = l.dummy(0, 6, { hp: 2e5 });
    l.go(2);
    expect(l.named(strong)).toBe(true);
    expect(l.named(weak)).toBe(false);
    expect(l.count('epitaph')).toBe(1);
    // Until it dies: two more casts later it still wears the name, and nobody else does.
    l.go(10);
    expect(l.named(strong)).toBe(true);
    expect(l.named(weak)).toBe(false);
    near(namedBonus(1), 1.25, 0.01);
  },
};
P['skill:last-words:rank2'] = {
  says: '50% more carving damage',
  holds: () => near(carve(2) / carve(1), 1.5),
};
P['skill:last-words:rank3'] = {
  says: 'Two enemies are Named at once',
  holds: () => {
    const names = (rank: number) => {
      const l = lab([own(WORDS, rank)]);
      const ids = [l.dummy(0, 3), l.dummy(0, 5), l.dummy(0, 7)];
      l.go(12);
      return ids.filter((id) => l.named(id)).length;
    };
    expect(names(2)).toBe(1);
    expect(names(3)).toBe(2);
  },
};
P['skill:last-words:rank4'] = {
  says: 'The Named take 50% more damage from everything, up from 25%',
  holds: () => {
    near(namedBonus(3), 1.25, 0.01);
    near(namedBonus(4), 1.5, 0.01);
  },
};
P['skill:last-words:rank5'] = {
  says: 'When the Named dies, the name passes to the strongest enemy near it',
  holds: () => {
    const passes = (rank: number) => {
      const l = lab([own(WORDS, rank)]);
      const first = l.dummy(0, 4, { hp: 3e5 });
      const weak = l.dummy(1.5, 5);
      const strong = l.dummy(0, 6, { hp: 2e5 });
      l.go(2);
      expect(l.named(first)).toBe(true);
      l.w.kill(l.idx(first));
      l.go(0.5);
      expect(l.named(weak)).toBe(false);
      return l.named(strong);
    };
    expect(passes(4)).toBe(false);
    expect(passes(5)).toBe(true);
  },
};
P['skill:last-words:oath'] = {
  says: 'When the Named dies it bursts, hitting everything near it for a quarter of its full life. Elites and the Bell-Eater take a heavy blow instead.',
  holds: () => {
    const burst = (oath: OwnedSkill['oath']) => {
      const l = lab([own(WORDS, oath ? 6 : 5, oath)]);
      const first = l.dummy(0, 4, { hp: 4e5 });
      const by = l.dummy(0, 6, { hp: 3e5 });
      const elite = l.dummy(2, 4, { kind: K_KNIGHT, hp: 2e5 });
      const far = l.dummy(0, 10, { hp: 1e5 });
      l.go(2);
      expect(l.named(first)).toBe(true);
      l.w.kill(l.idx(first));
      l.go(0.3);
      const hit = (id: number) => Math.max(0, ...l.hits(id, WORDS).map((h) => h.amount));
      return { by: hit(by), elite: hit(elite), far: hit(far) };
    };
    expect(burst(null)).toEqual({ by: 0, elite: 0, far: 0 });
    const b = burst('oath');
    // A quarter of 400000 (the name has passed on by then, so allow the Named bonus on top).
    expect(b.by).toBeGreaterThanOrEqual(1e5);
    expect(b.by).toBeLessThanOrEqual(1.5e5);
    expect(b.elite).toBe(HEAVY_BLOW);
    expect(b.far).toBe(0);
  },
};

// ------------------------------------------------------------- Pallbearers ----

/** The first slam's hit on a ring of still dead (or the largest, with `max`). */
function slam(skills: OwnedSkill[], o: { pinned?: boolean; lit?: boolean; rest?: object } = {}) {
  const l = lab(skills, o.rest ?? {});
  const ids = l.ring();
  if (o.pinned) for (const id of ids) l.pin(id);
  if (o.lit) l.w.ground.add('candle', 0, 0, 9, 60, 'candlelight', CANDLES);
  l.go(6);
  const skill = skills[0]!.id;
  const hits = l.events.filter((e): e is Hit => e.type === 'hit' && e.skill === skill);
  expect(hits.length).toBeGreaterThan(0);
  return { l, first: hits[0]!.amount, max: Math.max(...hits.map((h) => h.amount)) };
}

function slamsIn(rank: number, seconds: number): number {
  const l = lab([own(PALL, rank)]);
  l.go(seconds);
  return l.count('slam');
}

P['skill:pallbearers:blurb'] = {
  says: 'Four spirits carry a coffin around you and bring it down hard.',
  holds: () => {
    const { l, first } = slam([own(PALL)]);
    expect(l.count('coffin')).toBe(1);
    expect(l.count('bearer')).toBe(4);
    expect(l.count('slam')).toBeGreaterThan(0);
    // Hard: the heaviest single hit of the nine at rank 1.
    expect(first).toBeGreaterThan(40);
  },
};
P['skill:pallbearers:rank2'] = {
  says: 'The coffin slams more often',
  holds: () => near(slamsIn(2, 60) / slamsIn(1, 60), 1 / 0.75, 0.08),
};
P['skill:pallbearers:rank3'] = {
  says: '50% more slam damage',
  holds: () => near(slam([own(PALL, 3)]).first / slam([own(PALL, 2)]).first, 1.5),
};
P['skill:pallbearers:rank4'] = {
  says: 'A second coffin',
  holds: () => {
    expect(slam([own(PALL, 3)]).l.count('coffin')).toBe(1);
    expect(slam([own(PALL, 4)]).l.count('coffin')).toBe(2);
  },
};
P['skill:pallbearers:rank5'] = {
  says: 'A wider slam',
  holds: () => {
    const wide = slam([own(PALL, 5)]).l.scale.get('slam')!;
    const narrow = slam([own(PALL, 4)]).l.scale.get('slam')!;
    near(wide / narrow, 1.35);
  },
};
P['skill:pallbearers:use:candlelight'] = {
  says: 'The coffin slams twice as hard in candlelight.',
  holds: () => {
    const dark = slam([own(PALL)]);
    const lit = slam([own(PALL)], { lit: true });
    expect(lit.first).toBe(dark.first * 2);
    expect(dark.l.chained('carried-by-candlelight')).toBe(false);
    expect(lit.l.chained('carried-by-candlelight')).toBe(true);
  },
};
P['skill:pallbearers:use:pinned'] = {
  says: 'The coffin crushes the Pinned for three times the damage.',
  holds: () => {
    const free = slam([own(PALL)]);
    const pinned = slam([own(PALL)], { pinned: true });
    expect(pinned.first).toBe(free.first * 3);
    expect(free.l.chained('crushed-in-place')).toBe(false);
    expect(pinned.l.chained('crushed-in-place')).toBe(true);
  },
};
P['skill:pallbearers:oath'] = {
  says: 'The bearers block enemies and their shots.',
  holds: () => {
    const blocked = (oath: OwnedSkill['oath']) => {
      const l = lab([own(PALL, oath ? 6 : 5, oath)]);
      const foe = l.dummy(0, 20);
      l.go(7);
      const hp = l.w.hero.hp;
      const cost = l.hurt(foe, 10, 0, 'toll');
      expect(hp - l.w.hero.hp).toBe(cost);
      return cost;
    };
    expect(blocked(null)).toBe(10);
    expect(blocked('oath')).toBe(0);
    // Enemies too: the dead that walk into the coffin are shoved back from it.
    const l = lab([own(PALL, 6, 'oath')]);
    l.ring(3.2, 12);
    const walker = l.dummy(0, 3.2, { loose: true });
    let moved = 0;
    l.go(8, () => {
      const p = l.pos(walker);
      moved = Math.max(moved, Math.hypot(p.x, p.z - 3.2));
    });
    expect(moved).toBeGreaterThan(0.3);
  },
};
P['skill:pallbearers:awakened'] = {
  says: 'The coffins march through the horde to the nearest elite.',
  holds: () => {
    const reached = (oath: OwnedSkill['oath']) => {
      const l = lab([own(PALL, 6, oath)]);
      const elite = l.dummy(0, 15, { kind: K_KNIGHT });
      l.go(10);
      return l.hits(elite, PALL).length > 0;
    };
    expect(reached('oath')).toBe(false);
    expect(reached('awakened')).toBe(true);
  },
};

// ----------------------------------------------------------- Grasping Plot ----

/** The plots open after the first cast, with one target to open under. */
function plots(rank: number, rest = {}) {
  const l = lab([own(PLOT, rank)], rest);
  const d = l.dummy(0, 4);
  l.go(1.1);
  const open = l.ground('plot');
  expect(open.length).toBeGreaterThan(0);
  return { l, d, first: open[0]!, count: open.length };
}

/** Damage one plot does in its first two seconds. */
const plotBite = (rank: number) => lostTo([own(PLOT, rank)], 0, 4, 2.9);

P['skill:grasping-plot:blurb'] = {
  says: 'Hands break out of a patch of ground and hold whatever walks over it.',
  holds: () => {
    const { l, d, first } = plots(1);
    expect(Math.hypot(first.x, first.z - 4)).toBeLessThan(first.r);
    l.go(0.5);
    expect(l.pinnedEver(d)).toBe(true);
    expect(l.hits(d, PLOT).length).toBeGreaterThan(0);
  },
};
P['skill:grasping-plot:rank2'] = {
  says: '40% more damage',
  holds: () => near(plotBite(2) / plotBite(1), 1.4),
};
P['skill:grasping-plot:rank3'] = {
  says: 'Two plots open at a time',
  holds: () => {
    expect(plots(2).count).toBe(1);
    expect(plots(3).count).toBe(2);
  },
};
P['skill:grasping-plot:rank4'] = {
  says: '40% more damage, and plots stay open two seconds longer',
  holds: () => {
    near(plotBite(4) / plotBite(3), 1.4);
    near(plots(4).first.life - plots(3).first.life, 2, 0.01);
  },
};
P['skill:grasping-plot:rank5'] = {
  says: 'Plots are 50% wider',
  holds: () => near(plots(5).first.r / plots(4).first.r, 1.5),
};
P['skill:grasping-plot:use:grave'] = {
  says: 'Plots rise from fresh graves, twice as wide.',
  holds: () => {
    const l = lab([own(PLOT)]);
    l.dummy(0, 4);
    l.w.addGrave(3, 0);
    l.go(1.1);
    const open = l.ground('plot');
    expect(open.length).toBe(1);
    expect(Math.hypot(open[0]!.x - 3, open[0]!.z)).toBeLessThan(0.01);
    near(open[0]!.r / plots(1).first.r, 2, 0.01);
    expect(l.chained('the-graves-hold')).toBe(true);
  },
};
P['skill:grasping-plot:oath'] = {
  says: 'Anything that dies on a plot leaves a fresh grave.',
  holds: () => {
    const graves = (oath: OwnedSkill['oath']) => {
      const l = lab([own(PLOT, oath ? 6 : 5, oath)]);
      const d = l.dummy(0, 4, { hp: 1 });
      const off = l.dummy(0, -12, { hp: 1 });
      l.go(2);
      expect(l.alive(d)).toBe(false);
      // Dying off a plot leaves nothing.
      l.w.kill(l.idx(off));
      l.go(0.2);
      return l.ground('grave').length;
    };
    expect(graves(null)).toBe(0);
    expect(graves('oath')).toBe(1);
  },
};

// -------------------------------------------------------- Murder of Ravens ----

function dive(rank: number, pinned = false): number {
  const l = lab([own(RAVENS, rank)]);
  const d = l.dummy(0, 4);
  if (pinned) l.pin(d);
  l.go(3);
  return l.hits(d, RAVENS)[0]!.amount;
}

function flock(skills: OwnedSkill[], rest = {}): number {
  const l = lab(skills, rest);
  l.dummy(0, 4);
  l.go(1);
  return l.count('raven');
}

P['skill:murder-of-ravens:blurb'] = {
  says: 'Ravens circle overhead, then dive.',
  holds: () => {
    const l = lab([own(RAVENS)]);
    l.go(1);
    // Overhead, with nothing to dive at.
    expect(l.count('raven')).toBe(3);
    for (const a of l.sim.run.view.actors) expect(a.y).toBeGreaterThan(2);
    const d = l.dummy(0, 4);
    l.go(3);
    expect(l.hits(d, RAVENS).length).toBeGreaterThan(0);
  },
};
P['skill:murder-of-ravens:rank2'] = {
  says: '40% more damage',
  holds: () => near(dive(2) / dive(1), 1.4, 0.07),
};
P['skill:murder-of-ravens:rank3'] = {
  says: 'Two more ravens join the flock',
  holds: () => {
    expect(flock([own(RAVENS, 2)])).toBe(3);
    expect(flock([own(RAVENS, 3)])).toBe(5);
  },
};
P['skill:murder-of-ravens:rank4'] = {
  says: '40% more damage, and dives on the Pinned hit three times as hard, up from twice',
  holds: () => {
    near(dive(4) / dive(3), 1.4, 0.07);
    near(dive(3, true) / dive(3), 2, 0.03);
    near(dive(4, true) / dive(4), 3, 0.03);
  },
};
P['skill:murder-of-ravens:rank5'] = {
  says: 'Each dive also hits a second enemy close by',
  holds: () => {
    const second = (rank: number) => {
      const l = lab([own(RAVENS, rank)]);
      // The flock goes for the Pinned one; the other stands two metres from it.
      const a = l.dummy(0, 4);
      const b = l.dummy(0, 6);
      const far = l.dummy(0, 9);
      l.go(6, () => l.pin(a));
      expect(l.hits(a, RAVENS).length).toBeGreaterThan(0);
      expect(l.hits(far, RAVENS).length).toBe(0);
      return l.hits(b, RAVENS).length / l.hits(a, RAVENS).length;
    };
    expect(second(4)).toBe(0);
    expect(second(5)).toBe(1);
  },
};
P['skill:murder-of-ravens:use:named'] = {
  says: 'The ravens dive at the Named first.',
  holds: () => {
    const l = lab([own(RAVENS), own(WORDS)]);
    const near_ = l.dummy(0, 3);
    const named = l.dummy(0, 8, { hp: 2e5 });
    l.go(9);
    expect(l.named(named)).toBe(true);
    expect(l.hits(named, RAVENS).filter((h) => h.at > 3).length).toBeGreaterThan(3);
    expect(l.hits(near_, RAVENS).filter((h) => h.at > 3).length).toBe(0);
    expect(l.chained('carrion-call')).toBe(true);
  },
};
P['skill:murder-of-ravens:use:pinned'] = {
  says: 'The ravens hit the Pinned twice as hard.',
  holds: () => {
    expect(dive(1, true)).toBe(dive(1) * 2);
    const l = lab([own(RAVENS)]);
    const free = l.dummy(0, 3);
    const pinned = l.dummy(0, 7);
    l.go(3, () => l.pin(pinned));
    // And they go for the Pinned before the nearer one.
    expect(l.hits(pinned, RAVENS).length).toBeGreaterThan(0);
    expect(l.hits(free, RAVENS).length).toBe(0);
    expect(l.chained('pecked-where-they-stand')).toBe(true);
  },
};
P['skill:murder-of-ravens:oath'] = {
  says: 'The flock leaves you and circles the Named, diving at it without pause until it dies.',
  holds: () => {
    const watch = (oath: OwnedSkill['oath']) => {
      const l = lab([own(RAVENS, oath ? 6 : 5, oath), own(WORDS)]);
      const named = l.dummy(0, 12, { hp: 3e5 });
      let sum = 0;
      let n = 0;
      l.go(8, () => {
        if (l.time < 4) return;
        for (const a of l.sim.run.view.actors) {
          if (a.part !== 'raven') continue;
          sum += Math.hypot(a.x, a.z - 12);
          n++;
        }
      });
      return { away: sum / n, dives: l.hits(named, RAVENS).filter((h) => h.at >= 4).length };
    };
    const plain = watch(null);
    const oath = watch('oath');
    expect(plain.away).toBeGreaterThan(6);
    expect(oath.away).toBeLessThan(3.5);
    // Without pause: a dive every 0.3 s for four seconds.
    expect(oath.dives).toBeGreaterThanOrEqual(11);
    expect(plain.dives).toBe(0);
  },
};

// -------------------------------------------------------------- Fence Line ----

const FENCE: SkillId = 'fence-line';
const CENSER: SkillId = 'censer';
const HOUND: SkillId = 'restless-hound';

/** The first row over one still target four metres ahead (the first cast is at 0.9 s). */
function fence(rank: number, oath: OwnedSkill['oath'] = null, rest = {}) {
  const l = lab([own(FENCE, rank, oath)], rest);
  const d = l.dummy(0, 4);
  l.go(1);
  const rows = l.sim.run.view.actors.filter((a) => a.part === 'row').map((a) => ({ ...a }));
  expect(rows.length).toBeGreaterThan(0);
  return { l, d, rows, spear: l.lost(d) };
}

/** Seconds the first row stands. */
function fenceStands(rank: number, rest = {}): number {
  const { l, rows } = fence(rank, null, rest);
  const id = rows[0]!.id;
  let steps = 0;
  l.go(9, () => {
    if (l.sim.run.view.actors.some((a) => a.id === id)) steps++;
  });
  return 1 + steps / 60 - 0.9;
}

/**
 * One of the dead walks at the standing row from behind it. Returns how near you it got while
 * the row stood, and what the fence did to it.
 */
function trespass(rank: number, oath: OwnedSkill['oath'] = null) {
  const { l, rows } = fence(rank, oath);
  const id = rows[0]!.id;
  const walker = l.dummy(0.5, 5.2, { loose: true });
  l.w.en.speed[l.idx(walker)] = 2.1;
  let nearest = 99;
  l.go(2, () => {
    if (!l.sim.run.view.actors.some((a) => a.id === id)) return;
    nearest = Math.min(nearest, l.pos(walker).z);
  });
  return { l, walker, nearest };
}

P['skill:fence-line:blurb'] = {
  says: 'A row of iron pickets bursts from the ground. It pins the dead it spears, and the rest cannot cross it.',
  holds: () => {
    const { l, d, rows } = fence(1);
    // The row bursts up across the dead, side on to you.
    expect(rows).toHaveLength(1);
    expect(rows[0]!.z).toBeCloseTo(4, 3);
    expect(Math.abs(Math.cos(rows[0]!.yaw))).toBeLessThan(1e-3);
    expect(l.hits(d, FENCE)).toHaveLength(1);
    expect(l.pinnedEver(d)).toBe(true);
    // One that comes after is stopped at the row: it presses against it and gets no nearer.
    const t = trespass(1);
    expect(t.nearest).toBeGreaterThan(4.4);
    expect(t.nearest).toBeLessThan(4.6);
    expect(t.l.hits(t.walker, FENCE)).toHaveLength(0);
  },
};
P['skill:fence-line:rank2'] = {
  says: '40% more damage',
  holds: () => near(fence(2).spear / fence(1).spear, 1.4, 0.001),
};
P['skill:fence-line:rank3'] = {
  says: 'Eleven pickets in the row instead of seven',
  holds: () => {
    expect(fence(2).rows[0]!.y).toBe(7);
    expect(fence(3).rows[0]!.y).toBe(11);
    // The longer row spears one that the short row misses.
    const wide = (rank: number) => {
      const l = lab([own(FENCE, rank)]);
      l.dummy(0, 4);
      l.dummy(0.6, 4);
      const far = l.dummy(-4.2, 4);
      l.go(1);
      return l.hits(far, FENCE).length;
    };
    expect(wide(2)).toBe(0);
    expect(wide(3)).toBe(1);
  },
};
P['skill:fence-line:rank4'] = {
  says: '40% more damage, and the fence stands 2 seconds longer',
  holds: () => {
    near(fence(4).spear / fence(3).spear, 1.4, 0.001);
    near(fenceStands(4) - fenceStands(3), 2, 0.02);
  },
};
P['skill:fence-line:rank5'] = {
  says: 'A second row bursts up behind the first',
  holds: () => {
    expect(fence(4).rows).toHaveLength(1);
    const two = fence(5)
      .rows.map((r) => r.z)
      .sort((a, b) => a - b);
    expect(two).toHaveLength(2);
    expect(two[0]!).toBeCloseTo(4, 3);
    expect(two[1]!).toBeGreaterThan(5);
  },
};
P['skill:fence-line:oath'] = {
  says: 'The dead that walk into a standing fence are speared on it: hurt, and Pinned.',
  holds: () => {
    const plain = trespass(5);
    expect(plain.l.hits(plain.walker, FENCE)).toHaveLength(0);
    expect(plain.l.pinnedEver(plain.walker)).toBe(false);
    const oath = trespass(6, 'oath');
    expect(oath.l.hits(oath.walker, FENCE).length).toBeGreaterThan(0);
    expect(oath.l.pinnedEver(oath.walker)).toBe(true);
    expect(oath.nearest).toBeGreaterThan(4.4);
  },
};

P['skill:fence-line:awakened'] = {
  says: 'Each second a row stands, its pickets drive up again and spear what is on them.',
  holds: () => {
    const speared = (oath: OwnedSkill['oath']) => {
      const { l, d } = fence(6, oath);
      const first = l.hits(d, FENCE);
      expect(first).toHaveLength(1);
      l.go(3.05);
      return { first: first[0]!.amount, more: l.hits(d, FENCE).slice(1) };
    };
    const sworn = speared('oath');
    const deep = speared('awakened');
    // Driven up once a second while the row stands, each time for a share of the burst.
    expect(deep.more.length).toBeGreaterThanOrEqual(sworn.more.length + 3);
    const drives = deep.more.filter((h) => h.amount < deep.first);
    expect(drives.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < drives.length; k++) near(drives[k]!.at - drives[k - 1]!.at, 1, 0.03);
  },
};
// ------------------------------------------------------------------ Censer ----

/** Life a still target under the censer's path loses in two turns of the chain. */
const censerStrike = (rank: number, rest = {}) => lostTo([own(CENSER, rank)], 0, 2.6, 4.2, rest);

/** The longest any one puff of smoke hangs, in seconds. */
function smokeHangs(rank: number): number {
  const l = lab([own(CENSER, rank)]);
  const seen = new Map<number, number>();
  l.go(6, () => {
    for (const a of l.sim.run.view.actors) {
      if (a.part === 'smoke') seen.set(a.id, (seen.get(a.id) ?? 0) + 1);
    }
  });
  return Math.max(...seen.values()) / 60;
}

P['skill:censer:blurb'] = {
  says: 'A censer swings round you on its chain, trailing smoke. The dead in the smoke move at half speed.',
  holds: () => {
    const l = lab([own(CENSER)]);
    const d = l.dummy(0, -2.6);
    const walker = l.dummy(0, 9, { loose: true });
    l.w.en.speed[l.idx(walker)] = 2;
    let fast = 0;
    let slow = 99;
    let last = 9;
    const round: number[] = [];
    l.go(4.5, () => {
      for (const a of l.sim.run.view.actors) {
        if (a.part === 'censer') round.push(Math.hypot(a.x, a.z));
      }
      const z = l.pos(walker).z;
      const step = (last - z) * 60;
      last = z;
      if (z > 1.5) {
        fast = Math.max(fast, step);
        if (step > 0.01) slow = Math.min(slow, step);
      }
    });
    expect(l.count('censer')).toBe(1);
    for (const r of round) expect(r).toBeCloseTo(2.6, 3);
    expect(l.count('smoke')).toBeGreaterThan(10);
    expect(l.hits(d, CENSER).length).toBeGreaterThan(1);
    // Outside the smoke it walks at its own pace; inside, at half of it.
    near(fast, 2, 0.01);
    near(slow, 1, 0.01);
  },
};
P['skill:censer:rank2'] = {
  says: '40% more damage',
  holds: () => near(censerStrike(2) / censerStrike(1), 1.4, 0.001),
};
P['skill:censer:rank3'] = {
  says: 'A second censer swings opposite the first',
  holds: () => {
    const swing = (rank: number) => {
      const l = lab([own(CENSER, rank)]);
      l.go(1);
      return l.sim.run.view.actors.filter((a) => a.part === 'censer');
    };
    expect(swing(2)).toHaveLength(1);
    const two = swing(3);
    expect(two).toHaveLength(2);
    // Opposite: you stand midway between them.
    expect(two[0]!.x + two[1]!.x).toBeCloseTo(0, 3);
    expect(two[0]!.z + two[1]!.z).toBeCloseTo(0, 3);
  },
};
P['skill:censer:rank4'] = {
  says: '40% more damage, and the smoke hangs twice as long',
  holds: () => {
    near(censerStrike(4) / censerStrike(3), 1.4, 0.001);
    near(smokeHangs(4) / smokeHangs(3), 2, 0.02);
  },
};
P['skill:censer:rank5'] = {
  says: 'The chain lets out: the censers swing 50% wider',
  holds: () => {
    const chain = (rank: number) =>
      lab([own(CENSER, rank)])
        .go(1)
        .scale.get('censer') ?? 0;
    near(chain(5) / chain(4), 1.5, 0.001);
    const l = lab([own(CENSER, 5)]).go(1);
    for (const a of l.sim.run.view.actors) {
      if (a.part === 'censer') expect(Math.hypot(a.x, a.z)).toBeCloseTo(3.9, 3);
    }
  },
};
P['skill:censer:use:candlelight'] = {
  says: 'The smoke catches fire in candlelight and burns the dead inside it.',
  holds: () => {
    const smoked = (lit: boolean) => {
      const l = lab([own(CENSER)]);
      if (lit) l.w.ground.add('candle', 0, 0, 9, 60, 'candlelight', CANDLES);
      const d = l.dummy(0, 3.4);
      l.go(6);
      return { l, lost: l.lost(d), hits: l.hits(d, CENSER).length };
    };
    const dark = smoked(false);
    const lit = smoked(true);
    expect(dark.lost).toBeGreaterThan(0);
    expect(lit.hits).toBeGreaterThan(dark.hits + 5);
    expect(lit.lost).toBeGreaterThan(dark.lost * 2);
    expect(lit.l.chained('smoke-and-flame')).toBe(true);
    expect(dark.l.chained('smoke-and-flame')).toBe(false);
    // And the burning smoke shows as burning.
    expect(lit.l.count('smoke-lit')).toBeGreaterThan(0);
    expect(dark.l.count('smoke-lit')).toBe(0);
  },
};
P['skill:censer:oath'] = {
  says: 'Anything that dies in the smoke bursts into a cloud of it.',
  holds: () => {
    const widest = (rank: number, oath: OwnedSkill['oath']) => {
      const l = lab([own(CENSER, rank, oath)]);
      l.go(1.5);
      // It stands in the trail (the chain is out at rank 5) with no life to speak of: the next
      // pass of the bowl kills it.
      const d = l.dummy(0, 3.9, { hp: 5 });
      l.go(3);
      expect(l.alive(d)).toBe(false);
      return l.scale.get('smoke') ?? 0;
    };
    expect(widest(5, null)).toBeLessThan(1);
    expect(widest(6, 'oath')).toBeGreaterThan(1.5);
  },
};

P['skill:censer:awakened'] = {
  says: 'Each turn, the censer flings a coal into the thickest crowd. It bursts into smoke.',
  holds: () => {
    const flung = (oath: OwnedSkill['oath']) => {
      const l = lab([own(CENSER, 6, oath)]);
      // A knot of the dead well beyond the swing, and one alone on the other side.
      const knot = [l.dummy(0, 6.5), l.dummy(0.6, 6.8), l.dummy(-0.6, 6.8), l.dummy(0, 7.2)];
      const lone = l.dummy(0, -6.5);
      let smokeAtKnot = false;
      l.go(6, () => {
        for (const a of l.sim.run.view.actors) {
          if (a.part === 'smoke' && Math.hypot(a.x, a.z - 6.8) < 1.5) smokeAtKnot = true;
        }
      });
      const hit = knot.filter((d) => l.hits(d, CENSER).length > 0).length;
      return { hit, lone: l.hits(lone, CENSER).length, smokeAtKnot, turns: l.casts(CENSER).length };
    };
    const sworn = flung('oath');
    expect(sworn.hit).toBe(0);
    expect(sworn.smokeAtKnot).toBe(false);
    const coals = flung('awakened');
    expect(coals.turns).toBeGreaterThan(1);
    expect(coals.hit).toBe(4);
    expect(coals.lone).toBe(0);
    expect(coals.smokeAtKnot).toBe(true);
  },
};
// ---------------------------------------------------------- Restless Hound ----

/** One bite on a still target that cannot be dragged (it is Pinned). */
function bite(rank: number, rest = {}): number {
  const l = lab([own(HOUND, rank)], rest);
  const d = l.dummy(0, 6);
  for (let k = 0; k < 60 && l.hits(d, HOUND).length === 0; k++) l.go(0.1, () => l.pin(d));
  expect(l.hits(d, HOUND)).toHaveLength(1);
  return l.lost(d);
}

/** How many hounds there are with nothing to hunt. */
function pack(rank: number, rest = {}): number {
  const l = lab([own(HOUND, rank)], rest);
  l.go(1);
  return l.sim.run.view.actors.filter((a) => a.part === 'hound').length;
}

P['skill:restless-hound:blurb'] = {
  says: 'A bone hound guards your feet and drags the dead to you. It fetches soul shards too.',
  holds: () => {
    const l = lab([own(HOUND)]);
    const d = l.dummy(0, 8, { loose: true });
    l.go(3.4);
    expect(l.count('hound')).toBe(1);
    expect(l.hits(d, HOUND)).toHaveLength(1);
    const p = l.pos(d);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(5);
    // A shard lying far out of your reach: the hound runs out to it and it flies to you.
    const fetch = (skills: OwnedSkill[]) => {
      const f = lab(skills);
      f.go(0.5);
      f.w.shards.add(7, 0, 1);
      f.go(3);
      return f.w.shards.view.count;
    };
    expect(fetch([own(NAILS)])).toBe(1);
    expect(fetch([own(HOUND)])).toBe(0);
    // It guards your feet: one of the dead at your feet is bitten far more often than one out
    // at hunting range (each held still, so neither is dragged off).
    const bites = (z: number) => {
      const g = lab([own(HOUND)]);
      const id = g.dummy(0, z, { hp: 2e5 });
      g.go(5.2, () => g.pin(id));
      return g.hits(id, HOUND).length;
    };
    const far = bites(6);
    const feet = bites(1.2);
    expect(far).toBeLessThanOrEqual(2);
    expect(feet).toBeGreaterThanOrEqual(far + 3);
  },
};
P['skill:restless-hound:rank2'] = {
  says: '40% more damage',
  holds: () => near(bite(2) / bite(1), 1.4, 0.001),
};
P['skill:restless-hound:rank3'] = {
  says: 'A second hound',
  holds: () => {
    expect(pack(2)).toBe(1);
    expect(pack(3)).toBe(2);
  },
};
P['skill:restless-hound:rank4'] = {
  says: '40% more damage, and the hound bites again as it lets go',
  holds: () => {
    near(bite(4) / bite(3), 1.4, 0.001);
    const hunt = (rank: number) => {
      const l = lab([own(HOUND, rank)]);
      const d = l.dummy(0, 8, { loose: true });
      l.go(3.4);
      const hits = l.hits(d, HOUND);
      const p = l.pos(d);
      return { bites: hits.length, last: hits[hits.length - 1]!.at, from: Math.hypot(p.x, p.z) };
    };
    expect(hunt(3).bites).toBe(1);
    const four = hunt(4);
    expect(four.bites).toBe(2);
    // The second bite is at your feet, when the drag is done.
    expect(four.from).toBeLessThan(5);
    expect(four.last).toBeGreaterThan(1.8);
  },
};
P['skill:restless-hound:rank5'] = {
  says: 'Each hound drags two more of the dead along with its prey',
  holds: () => {
    const dragged = (rank: number) => {
      const l = lab([own(HOUND, rank)]);
      const ids: number[] = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ids.push(l.dummy(Math.sin(a) * 1.2, 8 + Math.cos(a) * 1.2, { loose: true }));
      }
      l.go(4);
      return ids.filter((id) => Math.hypot(l.pos(id).x, l.pos(id).z) < 5.5).length;
    };
    // Two hounds from rank 3: one each, then three each.
    expect(dragged(4)).toBe(2);
    expect(dragged(5)).toBe(6);
  },
};
P['skill:restless-hound:use:grave'] = {
  says: 'One more hound claws out of a fresh grave near you for each hunt.',
  holds: () => {
    const hounds = (graves: number) => {
      const l = lab([own(HOUND)]);
      for (let k = 0; k < graves; k++) l.w.addGrave(3 + k, -2);
      l.dummy(0, 6);
      l.dummy(2, 6);
      l.dummy(-2, 6);
      l.go(9);
      return { l, ever: l.count('hound'), left: pack(1) };
    };
    // Three hunts in nine seconds. A grave gives up one hound, for one hunt.
    const none = hounds(0);
    expect(none.ever).toBe(1);
    expect(none.l.chained('up-from-the-grave')).toBe(false);
    const one = hounds(1);
    expect(one.ever).toBe(2);
    expect(one.l.chained('up-from-the-grave')).toBe(true);
    expect(hounds(3).ever).toBe(4);
    // It crumbles when its hunt is done.
    const still = one.l.sim.run.view.actors.filter((a) => a.part === 'hound');
    expect(still).toHaveLength(1);
  },
};
P['skill:restless-hound:use:named'] = {
  says: 'The hound goes for the Named first and bites them twice as hard.',
  holds: () => {
    const l = lab([own(HOUND), own(WORDS)]);
    const near_ = l.dummy(0, 3);
    const named = l.dummy(0, 8, { hp: 2e5 });
    l.go(12, () => l.pin(near_));
    expect(l.named(named)).toBe(true);
    const bites = l.hits(named, HOUND).filter((h) => h.at > 4);
    expect(bites.length).toBeGreaterThan(1);
    expect(l.hits(near_, HOUND).filter((h) => h.at > 4)).toHaveLength(0);
    expect(l.chained('run-to-ground')).toBe(true);
    // Twice as hard, on top of what every blow gains against the Named.
    const plain = Math.round(bite(1));
    for (const h of bites) near(h.amount / plain, 2 * 1.25, 0.02);
  },
};
P['skill:restless-hound:oath'] = {
  says: 'Whatever a hound kills gets up as one more hound for a single hunt.',
  holds: () => {
    const hunt = (rank: number, oath: OwnedSkill['oath']) => {
      const l = lab([own(HOUND, rank, oath)]);
      // Two hounds: one goes for the tough one, the other kills the weak one.
      const weak = l.dummy(0, 5, { hp: 5 });
      l.dummy(3, 7);
      l.go(8);
      expect(l.alive(weak)).toBe(false);
      const left = l.sim.run.view.actors.filter((a) => a.part === 'hound').length;
      return { ever: l.count('hound'), left };
    };
    expect(hunt(5, null)).toEqual({ ever: 2, left: 2 });
    // The one it killed got up, hunted once and crumbled.
    expect(hunt(6, 'oath')).toEqual({ ever: 3, left: 2 });
  },
};

P['skill:restless-hound:awakened'] = {
  says: 'The hounds stop dragging. Each hunt, a hound runs down eight of the dead in turn.',
  holds: () => {
    const hunt = (oath: OwnedSkill['oath']) => {
      const l = lab([own(HOUND, 6, oath)]);
      // A wide ring of the dead, loose so a drag would show.
      const ids: number[] = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        ids.push(l.dummy(Math.sin(a) * 6, Math.cos(a) * 6, { loose: true }));
      }
      const at = ids.map((id) => l.pos(id));
      l.go(8);
      const bitten = ids.filter((id) => l.hits(id, HOUND).length > 0).length;
      const moved = Math.max(
        ...ids.map((id, k) => Math.hypot(l.pos(id).x - at[k]!.x, l.pos(id).z - at[k]!.z)),
      );
      return { bitten, moved, first: l.hits(ids[0]!, HOUND)[0]?.at ?? 0 };
    };
    const sworn = hunt('oath');
    expect(sworn.moved).toBeGreaterThan(1);
    const wild = hunt('awakened');
    expect(wild.bitten).toBeGreaterThanOrEqual(8);
    expect(wild.bitten).toBeGreaterThan(sworn.bitten * 2);
    expect(wild.moved).toBeLessThan(1);
  },
};
// ----------------------------------------------------------- Funeral March ----

const march = (): OwnedSkill => own(MARCH, 6);

P['skill:funeral-march:blurb'] = {
  says: 'The coffin carries the bell. Every slam tolls.',
  holds: () => {
    const l = lab([march()]);
    l.ring();
    // Out of any slam's reach, inside the toll's.
    const far = l.dummy(0, 7.6);
    l.go(12);
    expect(l.count('slam')).toBeGreaterThan(3);
    expect(l.count('ring')).toBe(l.count('slam'));
    expect(l.hits(far, MARCH).length).toBeGreaterThan(0);
  },
};
P['skill:funeral-march:use:candlelight'] = {
  says: 'The coffin slams twice as hard in candlelight, and the toll makes it flare.',
  holds: () => {
    const dark = slam([march()]);
    const lit = slam([march()], { lit: true });
    expect(lit.first).toBe(dark.first * 2);
    expect(lit.l.chained('carried-by-candlelight')).toBe(true);
    expect(lit.l.chained('toll-for-the-flame')).toBe(true);
    expect(dark.l.chained('toll-for-the-flame')).toBe(false);
  },
};
P['skill:funeral-march:use:pinned'] = {
  says: 'The coffin crushes the Pinned for three times the damage.',
  holds: () => {
    const free = slam([march()]);
    const pinned = slam([march()], { pinned: true });
    expect(pinned.first).toBe(free.first * 3);
    expect(pinned.l.chained('crushed-in-place')).toBe(true);
  },
};
P['skill:funeral-march:use:named'] = {
  says: 'The toll rings again from where the Named stands.',
  holds: () => {
    const echo = (withWords: boolean) => {
      const l = lab(withWords ? [march(), own(WORDS)] : [march()]);
      l.dummy(0, 5, { hp: 2e5 });
      l.go(10);
      return { chained: l.chained('the-bell-knows-the-name'), echoes: l.count('echo') > 0 };
    };
    expect(echo(false)).toEqual({ chained: false, echoes: false });
    expect(echo(true)).toEqual({ chained: true, echoes: true });
  },
};

// ----------------------------------------------------------- Ossuary Choir ----

/** The bell's hits on one target through the first toll and its repeat. */
function sung(rank: number): number[] {
  const l = lab([own(BELL), own(CHOIR, rank)]);
  const d = l.dummy(0, 3);
  l.go(2.6);
  return l.hits(d, BELL).map((h) => h.amount);
}

const choristers = (rank: number, rest = {}) => {
  const l = lab([own(BELL), own(CHOIR, rank)], rest);
  l.go(0.5);
  return l.count('chorister');
};

P['skill:ossuary-choir:blurb'] = {
  says: 'Two skeletal choristers stand behind you. Each repeats your Candle skills a beat later, at half strength.',
  holds: () => {
    expect(choristers(1)).toBe(2);
    const l = lab([own(BELL), own(CHOIR), own(ARC)]);
    const d = l.dummy(0, 2.5);
    l.go(2.6);
    const tolls = l.hits(d, BELL);
    // Each of the two repeats it.
    expect(tolls.map((h) => h.amount)).toEqual([12, 6, 6]);
    // A beat later.
    near(tolls[1]!.at - tolls[0]!.at, 0.7, 0.15);
    // Candle skills only: the Arc (Iron) swings once per cooldown, never twice.
    const swings = l.hits(d, ARC).map((h) => h.at);
    for (let k = 1; k < swings.length; k++) expect(swings[k]! - swings[k - 1]!).toBeGreaterThan(1);
    // The vow sits in its own slot.
    expect(skillSlotsUsed(l.sim.run.build)).toBe(2);
    // Behind you: the hero faces the target, the choir stands on the far side.
    for (const a of l.sim.run.view.actors) if (a.part === 'chorister') expect(a.z).toBeLessThan(0);
  },
};
P['skill:ossuary-choir:rank2'] = {
  says: 'The choir repeats at 75% strength, up from 50%',
  holds: () => {
    expect(sung(1)).toEqual([12, 6, 6]);
    expect(sung(2)).toEqual([12, 9, 9]);
  },
};
P['skill:ossuary-choir:rank3'] = {
  says: 'A third chorister',
  holds: () => {
    expect(choristers(2)).toBe(2);
    expect(choristers(3)).toBe(3);
  },
};
P['skill:ossuary-choir:rank4'] = {
  says: 'The choir repeats at full strength',
  holds: () => {
    expect(sung(3)).toEqual([12, 9, 9, 9]);
    expect(sung(4)).toEqual([12, 12, 12, 12]);
  },
};
P['skill:ossuary-choir:rank5'] = {
  says: 'A fourth chorister',
  holds: () => {
    expect(choristers(4)).toBe(3);
    expect(choristers(5)).toBe(4);
  },
};

// --------------------------------------------------------------- keepsakes ----

for (const rank of [1, 2, 3]) {
  const keep = (id: KeepsakeId) => ({ keepsakes: [{ id, rank }] });
  const pct = rank * 25;

  P[`keepsake:whetstone:${rank}`] = {
    says: `Swings deal ${pct}% more damage. Skills that mark an enemy deal ${rank * 15}% more.`,
    holds: () => {
      near(arcSwing(1, keep('whetstone')) / arcSwing(1), 1 + pct / 100, 0.01);
      near(carve(1, keep('whetstone')) / carve(1), 1 + (rank * 15) / 100, 0.01);
      // Nothing else: a thrown nail is no sharper.
      const nails = (rest: object) => lostTo([own(NAILS)], 0, 6, 1, rest);
      expect(nails(keep('whetstone'))).toBe(nails({}));
    },
  };
  P[`keepsake:spare-nails:${rank}`] = {
    says: `${['One', 'Two', 'Three'][rank - 1]} more projectile${rank > 1 ? 's' : ''} on everything thrown.`,
    holds: () => {
      expect(nailsThrown(1, keep('spare-nails'))).toBe(3 + rank);
      expect(wheelsRolled(1, keep('spare-nails'))).toBe(1 + rank);
    },
  };
  P[`keepsake:tallow:${rank}`] = {
    says: `Anything left on the ground lasts ${pct}% longer.`,
    holds: () => {
      const m = 1 + pct / 100;
      near(candle(1, keep('tallow')).first.life / candle(1).first.life, m, 0.01);
      near(plots(1, keep('tallow')).first.life / plots(1).first.life, m, 0.01);
      near(fenceStands(1, keep('tallow')) / fenceStands(1), m, 0.02);
      // The Arc's fresh graves too, and the gold line says so.
      near(arcGrave(1, keep('tallow')).life / arcGrave(1).life, m, 0.01);
      const build = lab([own(ARC)], keep('tallow')).sim.run.build;
      expect(keepsakeChainLine('tallow', build)).toContain(SKILLS[ARC].name);
    },
  };
  P[`keepsake:black-ribbon:${rank}`] = {
    says: `${['One', 'Two', 'Three'][rank - 1]} more spirit${rank > 1 ? 's' : ''} or beast${rank > 1 ? 's' : ''} per summon.`,
    holds: () => {
      expect(flock([own(RAVENS)], keep('black-ribbon'))).toBe(3 + rank);
      expect(slam([own(PALL)], { rest: keep('black-ribbon') }).l.count('coffin')).toBe(1 + rank);
      expect(choristers(1, keep('black-ribbon'))).toBe(2 + rank);
      expect(pack(1, keep('black-ribbon'))).toBe(1 + rank);
    },
  };
}

// -------------------------------------------------------------------- gear ----

const wear = (...gear: GearId[]) => ({ gear });

P['gear:long-spade'] = {
  says: "Gravedigger's Arc reaches twice as far.",
  holds: () => {
    expect(arcReaches(1, 0, 5.6)).toBe(false);
    expect(arcReaches(1, 0, 5.6, wear('long-spade'))).toBe(true);
    expect(arcReaches(1, 0, 7.4, wear('long-spade'))).toBe(false);
  },
};
P['gear:long-spade:cost'] = {
  says: 'It swings 35% slower.',
  holds: () => {
    const gap = (rest: object) => {
      const l = lab([own(ARC)], rest);
      l.dummy(0, 1.6);
      return castGap(l.go(12), ARC);
    };
    near(gap(wear('long-spade')) / gap({}), 1.35, 0.02);
  },
};
P['gear:nailers-hammer'] = {
  says: 'Coffin Nails fly in one tight line instead of a fan, and every nail passes through everything in its way.',
  holds: () => {
    const thrown = (rest: object) => {
      const l = lab([own(NAILS)], rest);
      const line = [5, 7, 9, 11].map((z) => l.dummy(0, z));
      // Where the fan's outer nail flies.
      const side = l.dummy(Math.sin(0.17) * 8, Math.cos(0.17) * 8);
      l.go(1.2);
      expect(l.casts(NAILS).length).toBe(1);
      return { line: line.map((id) => l.hits(id, NAILS).length), side: l.hits(side, NAILS).length };
    };
    expect(thrown({})).toEqual({ line: [1, 0, 0, 0], side: 1 });
    expect(thrown(wear('nailers-hammer'))).toEqual({ line: [3, 3, 3, 3], side: 0 });
  },
};
P['gear:veiled-helm'] = {
  says: 'You see elites three seconds before they rise, and the first hit from each one misses.',
  holds: () => {
    // The first hit from each elite misses; the second does not; the common dead never miss.
    const blows = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const a = l.dummy(0, 10, { kind: K_KNIGHT });
      const b = l.dummy(0, -10, { kind: K_KNIGHT });
      const c = l.dummy(10, 0);
      l.go(0.1);
      return [a, a, b, b, c].map((id) => l.hurt(id, 10, 0, 'cleave'));
    };
    expect(blows({})).toEqual([10, 10, 10, 10, 10]);
    expect(blows(wear('veiled-helm'))).toEqual([0, 10, 0, 10, 10]);

    // A real night: the warning is on the ground three seconds before the elite climbs out.
    const night = (helm: boolean) => {
      const sim = createSim({ seed: 'helm', classId: 'warden' });
      sim.run.choose({ kind: 'rite', rite: 'mourning' });
      if (helm) {
        sim.run.build.gear.helm = 'veiled-helm';
        sim.rebuild();
      }
      const input: RunInput = { moveX: 0, moveZ: 0 };
      const buf: RunEvent[] = [];
      let warnedAt = -1;
      let warnedX = 0;
      let warnedZ = 0;
      for (let s = 0; s < 60 * 200; s++) {
        while (sim.run.pending) {
          const c = botChoice(sim.run);
          if (!c) throw new Error('the bot has no answer');
          sim.run.choose(c);
        }
        sim.run.step(botInput(sim.run, input), 1 / 60);
        const tel = sim.run.view.telegraphs.find((t) => t.kind === 'rise');
        if (tel && warnedAt < 0) {
          warnedAt = sim.w.time;
          warnedX = tel.x;
          warnedZ = tel.z;
        }
        sim.run.drainEvents(buf);
        for (const e of buf) {
          if (e.type !== 'elite-rise') continue;
          return {
            rose: sim.w.time,
            warned: warnedAt < 0 ? -1 : sim.w.time - warnedAt,
            off: warnedAt < 0 ? 0 : Math.hypot(e.x - warnedX, e.z - warnedZ),
          };
        }
      }
      throw new Error('no elite rose');
    };
    const bare = night(false);
    const helm = night(true);
    expect(bare.warned).toBe(-1);
    near(helm.warned, 3, 0.02);
    expect(helm.off).toBeLessThan(0.01);
    // The warning is early; the elite is not late.
    near(helm.rose, bare.rose, 0.001);
  },
};
P['gear:epitaph-mask'] = {
  says: 'Last Words names an elite first whenever one is near, and every Named enemy drops three extra shards.',
  holds: () => {
    const mask = (rest: object) => {
      const l = lab([own(WORDS)], rest);
      const strong = l.dummy(0, 3, { hp: 5e5 });
      const elite = l.dummy(0, 8, { kind: K_KNIGHT, hp: 1e5 });
      l.go(2);
      const named = l.named(elite) ? 'elite' : l.named(strong) ? 'strong' : 'none';
      const before = l.w.shards.view.count;
      l.w.kill(l.idx(l.named(elite) ? elite : strong));
      return { named, shards: l.w.shards.view.count - before };
    };
    expect(mask({})).toEqual({ named: 'strong', shards: 1 });
    expect(mask(wear('epitaph-mask'))).toEqual({ named: 'elite', shards: 4 });
  },
};
P['gear:mourning-plate'] = {
  says: '30% more life. Taking a hit lights a Vigil Candle at your feet, at most once a second.',
  holds: () => {
    const plate = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const foe = l.dummy(0, 20);
      const lit: number[] = [];
      const candles = () => lit.push(l.ground('candle').length);
      l.go(0.2);
      l.hurt(foe, 1);
      l.go(0.5);
      candles();
      l.hurt(foe, 1);
      l.go(0.5);
      candles();
      // Seven tenths later, past the second but well short of two: it lights again.
      l.go(0.2);
      l.hurt(foe, 1);
      l.go(0.2);
      candles();
      const c = l.ground('candle')[0];
      // Each candle it lights is heard (a `gear` event at the hero's feet).
      const heard = l.events.filter((e) => e.type === 'gear' && e.gear === 'mourning-plate');
      return {
        life: l.w.hero.hpMax,
        lit,
        atFeet: c ? Math.hypot(c.x, c.z) < 0.01 : false,
        heard: heard.length,
      };
    };
    expect(plate({})).toEqual({ life: 100, lit: [0, 0, 0], atFeet: false, heard: 0 });
    expect(plate(wear('mourning-plate'))).toEqual({
      life: 130,
      lit: [1, 1, 2],
      atFeet: true,
      heard: 2,
    });
  },
};
P['gear:grave-shroud'] = {
  says: 'When your life falls below 30%, you sink into the earth for two seconds where nothing can touch you, and leave a fresh grave. Once every 40 seconds.',
  holds: () => {
    const l = lab([own(NAILS)], wear('grave-shroud'));
    const foe = l.dummy(0, 20);
    const h = l.w.hero;
    l.go(0.1);
    const seen = l.w.heroView;
    expect(seen.untouchableT).toBe(0);
    h.hp = 40;
    expect(l.hurt(foe, 5)).toBe(5);
    expect(l.ground('grave').length).toBe(0);
    // 35 to 29: under 30%.
    expect(l.hurt(foe, 6)).toBe(6);
    expect(l.ground('grave').length).toBe(1);
    expect(Math.hypot(l.ground('grave')[0]!.x, l.ground('grave')[0]!.z)).toBeLessThan(0.01);
    expect(l.hurt(foe, 50, 0, 'slam')).toBe(0);
    l.go(1.9);
    // The view says so while it lasts (the art draws a pale ward), and counts down.
    expect(seen.untouchableT).toBeGreaterThan(0.05);
    expect(seen.untouchableT).toBeLessThan(0.15);
    expect(l.hurt(foe, 50, 0, 'slam')).toBe(0);
    l.go(0.2);
    expect(seen.untouchableT).toBe(0);
    // Two seconds are up: blows land again, and the shroud does not answer twice in 40 seconds.
    expect(l.hurt(foe, 1)).toBe(1);
    expect(h.shroudT).toBe(0);
    l.go(35);
    h.hp = 29;
    expect(l.hurt(foe, 1)).toBe(1);
    expect(h.shroudT).toBe(0);
    l.go(3.5);
    h.hp = 31;
    expect(l.hurt(foe, 2)).toBe(2);
    expect(h.shroudT).toBe(2);
    // Without it, nothing of the kind.
    const bare = lab([own(NAILS)]);
    const f = bare.dummy(0, 20);
    bare.go(0.1);
    bare.w.hero.hp = 31;
    bare.hurt(f, 2);
    expect(bare.hurt(f, 2)).toBe(2);
    expect(bare.ground('grave').length).toBe(0);
  },
};
P['gear:pallbearers-tread'] = {
  says: 'Nothing can push you.',
  holds: () => {
    const shoved = (rest: object) => {
      const l = lab([own(NAILS)], rest);
      const foe = l.dummy(0, -6, { kind: K_KNIGHT });
      l.go(0.1);
      expect(l.hurt(foe, 5, 12, 'slam')).toBe(5);
      l.go(1);
      return Math.hypot(l.w.hero.x, l.w.hero.z);
    };
    expect(shoved({})).toBeGreaterThan(0.5);
    expect(shoved(wear('pallbearers-tread'))).toBe(0);
  },
};
P['gear:pallbearers-tread:cost'] = {
  says: 'You move 12% slower.',
  holds: () => {
    const walk = (rest: object) => {
      const l = lab([own(NAILS)], rest);
      l.input.moveX = 1;
      l.go(2);
      return l.w.hero.x;
    };
    near(walk(wear('pallbearers-tread')) / walk({}), 0.88, 0.005);
  },
};
P['gear:restless-boots'] = {
  says: 'Skills come round 15% faster while you move.',
  holds: () => {
    const base = restlessGap({}, false);
    near(restlessGap({}, true), base, 0.01);
    near(restlessGap(wear('restless-boots'), true) / base, 0.85, 0.02);
  },
};
P['gear:restless-boots:cost'] = {
  says: 'Skills come round 25% slower while you stand still.',
  holds: () => {
    near(restlessGap(wear('restless-boots'), false) / restlessGap({}, false), 1.25, 0.02);
  },
};
/** Seconds between Passing Bell's tolls, walking a slow circle or standing still. */
function restlessGap(rest: object, moving: boolean): number {
  {
    const gap = (rest: object, moving: boolean) => {
      const l = lab([own(BELL)], rest);
      let s = 0;
      return castGap(
        l.go(22, () => {
          // A slow circle, so the hero never meets the fence.
          const a = s++ / 120;
          l.input.moveX = moving ? Math.cos(a) : 0;
          l.input.moveZ = moving ? Math.sin(a) : 0;
        }),
        BELL,
      );
    };
    return gap(rest, moving);
  }
}
P['gear:bell-ringers-rope'] = {
  says: 'Passing Bell and Funeral March toll a second time, a moment after the first.',
  holds: () => {
    const tolls = (rest: object) => {
      const l = lab([own(BELL)], rest);
      const d = l.dummy(0, 3);
      l.go(3.4);
      return l.hits(d, BELL).map((h) => h.at);
    };
    expect(tolls({}).length).toBe(1);
    const twice = tolls(wear('bell-ringers-rope'));
    expect(twice.length).toBe(2);
    near(twice[1]! - twice[0]!, GEAR['bell-ringers-rope'].params.delay!, 0.05);
    const marching = (rest: object) => {
      const l = lab([march()], rest);
      l.go(12);
      return l.count('ring') / l.count('slam');
    };
    expect(marching({})).toBe(1);
    // (The last slam's second toll may still be a moment away when the clock stops.)
    expect(marching(wear('bell-ringers-rope'))).toBeGreaterThan(1.7);
    expect(marching(wear('bell-ringers-rope'))).toBeLessThanOrEqual(2);
  },
};
P['gear:rosary-of-teeth'] = {
  says: 'Every chain that fires heals you 2 life, up to 20 a second.',
  holds: () => {
    const after = (rest: object) => {
      const l = lab([own(WHEEL)], rest);
      const d = l.dummy(0, 4);
      l.pin(d);
      l.w.hero.hp = 50;
      l.go(1.4);
      expect(l.events.filter((e) => e.type === 'chain').length).toBe(1);
      return l;
    };
    const bare = after({});
    const worn = after(wear('rosary-of-teeth'));
    // Mending is slower the more life you have, so the life gained is a hair under the heal.
    near(worn.w.hero.hp - bare.w.hero.hp, 2, 0.08);
    // Every chain there is, again and again as fast as chains can fire: over two seconds it
    // heals forty (20 a second), not the hundreds the chains alone would give.
    const ids = [
      'nailed-and-broken',
      'crushed-in-place',
      'pecked-where-they-stand',
      'a-light-for-the-dead',
      'the-graves-hold',
      'toll-for-the-flame',
      'the-bell-knows-the-name',
      'carried-by-candlelight',
      'carrion-call',
    ] as const;
    const storm = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.125) {
        for (const c of ids) worn.w.chain(c, NAILS, WHEEL, 0, 0, 0, 0);
        worn.go(0.125);
      }
    };
    worn.w.hero.hp = 10;
    storm(1);
    const hp = worn.w.hero.hp;
    storm(2);
    near(worn.w.hero.hp - hp, 40, 1.5);
  },
};
P['gear:sextons-flail'] = {
  says: 'Hearse Wheel pins what it rolls over on the way out, and breaks them on the way back.',
  holds: () => {
    const rolled = (rest: object) => {
      const l = lab([own(WHEEL)], rest);
      const d = l.dummy(0, 4, { loose: true });
      // The way out has passed it by 1.3 s; the wheel is home by 2.6 s.
      l.go(1.3);
      const p = l.pos(d);
      l.go(1.3);
      return {
        pinned: l.pinnedEver(d),
        broke: l.chained('nailed-and-broken'),
        hits: l.hits(d, WHEEL).map((h) => h.amount),
        // Pinned, it is not knocked along by the wheel.
        moved: Math.hypot(p.x, p.z - 4) > 0.05,
      };
    };
    expect(rolled({})).toEqual({
      pinned: false,
      broke: false,
      hits: [WHEEL_TUNE.damage, WHEEL_TUNE.damage],
      moved: true,
    });
    expect(rolled(wear('sextons-flail'))).toEqual({
      pinned: true,
      broke: true,
      hits: [WHEEL_TUNE.damage, WHEEL_TUNE.damage * 3],
      moved: false,
    });
  },
};
P['gear:headsmans-axe'] = {
  says: 'Any blow that leaves a Pinned enemy under a third of its life kills it. Elites are spared.',
  holds: () => {
    const axe = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const pinned = l.dummy(0, 20, { hp: 100 });
      const free = l.dummy(0, -20, { hp: 100 });
      const elite = l.dummy(20, 0, { kind: K_KNIGHT, hp: 100 });
      l.go(0.1);
      l.pin(pinned);
      l.pin(elite);
      const out: boolean[] = [];
      // 100 to 40: over a third, it stands. 40 to 30: under a third.
      l.w.hit(l.idx(pinned), 60, null);
      out.push(l.alive(pinned));
      l.w.hit(l.idx(pinned), 10, null);
      out.push(l.alive(pinned));
      l.w.hit(l.idx(free), 90, null);
      out.push(l.alive(free));
      l.w.hit(l.idx(elite), 90, null);
      out.push(l.alive(elite));
      // The axe is heard once, where its one kill fell (a `gear` event for the sound).
      l.go(0.05);
      const heard = l.events.flatMap((e) =>
        e.type === 'gear' && e.gear === 'headsmans-axe' ? [e] : [],
      );
      return { out, heard: heard.length, at: heard[0] ? [heard[0].x, heard[0].z] : null };
    };
    expect(axe({})).toEqual({ out: [true, true, true, true], heard: 0, at: null });
    expect(axe(wear('headsmans-axe'))).toEqual({
      out: [true, false, true, true],
      heard: 1,
      at: [0, 20],
    });
  },
};
P['gear:headsmans-axe:cost'] = {
  says: 'Your skills come round 10% slower.',
  holds: () => {
    // Every skill, not only the ones that pin.
    for (const skill of [ARC, BELL]) {
      const gap = (rest: object) => {
        const l = lab([own(skill)], rest);
        l.dummy(0, 1.6);
        return castGap(l.go(20), skill);
      };
      near(gap(wear('headsmans-axe')) / gap({}), 1.1, 0.02);
    }
  },
};
P['gear:deathwatch-helm'] = {
  says: 'Whatever hurts you is Named until it dies. The Named take more damage from everything.',
  holds: () => {
    const watch = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const foe = l.dummy(0, 20);
      const other = l.dummy(0, -20);
      l.go(0.1);
      const before = l.named(foe);
      expect(l.hurt(foe, 5)).toBe(5);
      l.go(8);
      l.w.hit(l.idx(foe), 100, null);
      l.w.hit(l.idx(other), 100, null);
      l.go(0.1);
      const marks = l.events.filter((e) => e.type === 'state' && e.state === 'named');
      return {
        before,
        named: l.named(foe),
        other: l.named(other),
        marks: marks.length,
        lost: [Math.round(l.lost(foe)), Math.round(l.lost(other))],
      };
    };
    expect(watch({})).toEqual({
      before: false,
      named: false,
      other: false,
      marks: 0,
      lost: [100, 100],
    });
    expect(watch(wear('deathwatch-helm'))).toEqual({
      before: false,
      named: true,
      other: false,
      marks: 1,
      lost: [125, 100],
    });
    // A blow that misses names nothing.
    const l = lab([own(ARC)], wear('deathwatch-helm', 'warding-nail'));
    const foe = l.dummy(0, 20, { kind: K_KNIGHT });
    l.go(0.1);
    expect(l.hurt(foe, 5, 0, 'cleave')).toBe(0);
    expect(l.named(foe)).toBe(false);
  },
};
P['gear:deathwatch-helm:cost'] = {
  says: 'The Named hit you a quarter harder.',
  holds: () => {
    const blows = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const foe = l.dummy(0, 20);
      const other = l.dummy(0, -20);
      l.go(0.1);
      // The first blow names it; the second comes from the Named. The other's first is plain.
      return [l.hurt(foe, 8), l.hurt(foe, 8), l.hurt(other, 8)];
    };
    expect(blows({})).toEqual([8, 8, 8]);
    expect(blows(wear('deathwatch-helm'))).toEqual([8, 10, 8]);
  },
};
P['gear:crown-of-tapers'] = {
  says: 'While you stand in candlelight, your skills come round 25% faster.',
  holds: () => {
    // Standing on your own candles you are always lit; with no candle the crown does nothing.
    const gap = (skill: SkillId, rest: object) => castGap(lab([own(skill)], rest).go(30), skill);
    near(gap(CANDLES, wear('crown-of-tapers')) / gap(CANDLES, {}), 0.75, 0.04);
    const cold = lab([own(ARC)], wear('crown-of-tapers'));
    cold.dummy(0, 1.6);
    const bare = lab([own(ARC)]);
    bare.dummy(0, 1.6);
    near(castGap(cold.go(20), ARC) / castGap(bare.go(20), ARC), 1, 0.001);
  },
};
P['gear:coffin-lid-plate'] = {
  says: 'No single blow can take more than 10 of your life.',
  holds: () => {
    const blows = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const foe = l.dummy(0, 20, { kind: K_KNIGHT });
      l.go(0.1);
      // Deep enough life that the burst cap (half of it in 3 s) never trims these four blows.
      l.w.hero.hpMax = l.w.hero.hp = 1000;
      return [8, 12, 30, 60].map((n) => l.hurt(foe, n, 0, 'slam'));
    };
    expect(blows({})).toEqual([8, 12, 30, 60]);
    expect(blows(wear('coffin-lid-plate'))).toEqual([8, 10, 10, 10]);
  },
};
P['gear:coffin-lid-plate:cost'] = {
  says: 'You have 15% less life.',
  holds: () => {
    const life = (rest: object) => lab([own(ARC)], rest).go(0.1).w.hero.hpMax;
    near(life(wear('coffin-lid-plate')) / life({}), 0.85, 0.01);
    expect(lab([own(ARC)], wear('coffin-lid-plate')).go(0.1).w.hero.hp).toBe(
      life(wear('coffin-lid-plate')),
    );
  },
};
P['gear:tallow-mail'] = {
  says: 'The dead standing in candlelight hurt you half as much.',
  holds: () => {
    const blows = (rest: object) => {
      const l = lab([own(CANDLES)], rest);
      const lit = l.dummy(0, 1.5);
      const dark = l.dummy(0, 20);
      l.go(1.5);
      expect(l.w.en.view.states[l.idx(lit)]! & STATE_BIT.candlelight).toBeTruthy();
      expect(l.w.en.view.states[l.idx(dark)]! & STATE_BIT.candlelight).toBeFalsy();
      return [l.hurt(lit, 10), l.hurt(dark, 10)];
    };
    expect(blows({})).toEqual([10, 10]);
    expect(blows(wear('tallow-mail'))).toEqual([5, 12.5]);
  },
};
P['gear:tallow-mail:cost'] = {
  says: 'The dead out of the light hurt you a quarter more.',
  holds: () => {
    // With no candle anywhere, every blow is a quarter more.
    const blow = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const foe = l.dummy(0, 20, { kind: K_KNIGHT });
      l.go(0.1);
      return [l.hurt(foe, 8), l.hurt(foe, 20, 0, 'slam')];
    };
    expect(blow({})).toEqual([8, 20]);
    expect(blow(wear('tallow-mail'))).toEqual([10, 25]);
  },
};
P['gear:lamplighters-boots'] = {
  says: 'Every ten metres you walk leaves a lit candle behind you.',
  holds: () => {
    const walk = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const lit: number[] = [];
      l.input.moveX = 1;
      // 1.9 s at 5 m/s is short of ten metres; 2.2 s is past it.
      l.go(1.9);
      lit.push(l.ground('candle').length);
      l.go(0.3);
      lit.push(l.ground('candle').length);
      const c = l.ground('candle')[0];
      const at = c ? Math.hypot(c.x - l.w.hero.x, c.z - l.w.hero.z) < 1 : false;
      const state = c?.state ?? null;
      l.input.moveX = -1;
      l.go(3);
      lit.push(l.ground('candle').length);
      // Standing still lights nothing more (and the first two burn out).
      l.input.moveX = 0;
      l.go(7);
      lit.push(l.ground('candle').length);
      return { lit, at, state };
    };
    expect(walk({})).toEqual({ lit: [0, 0, 0, 0], at: false, state: null });
    expect(walk(wear('lamplighters-boots'))).toEqual({
      lit: [0, 1, 2, 0],
      at: true,
      state: 'candlelight',
    });
    // They are counted apart from the candles your skill sets: none of yours goes out early.
    const both = lab([own(CANDLES)], wear('lamplighters-boots'));
    both.input.moveX = 1;
    both.go(3.3);
    const mine = lab([own(CANDLES)]);
    mine.input.moveX = 1;
    mine.go(3.3);
    expect(both.ground('candle').length).toBe(mine.ground('candle').length + 1);
  },
};
P['gear:lamplighters-boots:cost'] = {
  says: 'Shards must come 40% nearer before you gather them.',
  holds: () => {
    // A shard laid at a distance: taken from where it lies only when it is within reach.
    const takes = (rest: object, d: number) => {
      const l = lab([own(ARC)], rest);
      l.go(0.1);
      const at = l.w.mods.pickupRadius;
      l.w.shards.add(d, 0, 1);
      l.go(1.5);
      return { at, taken: l.w.shards.view.count === 0 };
    };
    const bare = takes({}, 2);
    const worn = takes(wear('lamplighters-boots'), 2);
    near(worn.at / bare.at, 0.6, 0.001);
    expect(bare.taken).toBe(true);
    expect(worn.taken).toBe(false);
    expect(takes(wear('lamplighters-boots'), 1.2).taken).toBe(true);
  },
};
P['gear:sextons-boots'] = {
  says: 'Step on a fresh grave and everything within 3 metres of it is Pinned for 2 seconds.',
  holds: () => {
    const step = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const nearby = l.dummy(4.5, 2);
      const far = l.dummy(3, 9);
      l.go(0.1);
      l.w.addGrave(3, 0);
      l.go(0.2);
      const early = l.pinnedEver(nearby);
      l.input.moveX = 1;
      l.go(0.6);
      l.input.moveX = 0;
      const held = l.w.en.pinT[l.idx(nearby)]!;
      // Off the grave and back on while it is still fresh: it holds only once.
      l.go(4.2);
      l.input.moveX = -1;
      l.go(0.5);
      l.input.moveX = 1;
      l.go(0.5);
      const pins = l.events.filter((e) => e.type === 'state' && e.state === 'pinned');
      return {
        early,
        nearby: l.pinnedEver(nearby),
        far: l.pinnedEver(far),
        pins: pins.length,
        grave: l.ground('grave').length,
        held,
      };
    };
    expect(step({})).toMatchObject({ early: false, nearby: false, far: false, pins: 0, grave: 1 });
    const worn = step(wear('sextons-boots'));
    expect(worn).toMatchObject({ early: false, nearby: true, far: false, pins: 1, grave: 1 });
    expect(worn.held).toBeGreaterThan(1.3);
    expect(worn.held).toBeLessThanOrEqual(2);
  },
};
P['gear:warding-nail'] = {
  says: 'The first enemy to strike you is Pinned for 3.5 seconds and its blow misses. Ready again after 8 seconds.',
  holds: () => {
    const struck = (rest: object) => {
      const l = lab([own(ARC)], rest);
      const a = l.dummy(0, 20);
      const b = l.dummy(0, -20);
      l.go(0.1);
      const out = [l.hurt(a, 10), l.hurt(b, 10)];
      const held = l.w.en.pinT[l.idx(a)]!;
      l.go(7.7);
      out.push(l.hurt(b, 10));
      l.go(0.4);
      out.push(l.hurt(b, 10), l.hurt(a, 10));
      l.go(0.1);
      return { out, held, a: l.pinnedEver(a), b: l.pinnedEver(b) };
    };
    expect(struck({})).toEqual({ out: [10, 10, 10, 10, 10], held: 0, a: false, b: false });
    expect(struck(wear('warding-nail'))).toEqual({
      out: [0, 10, 10, 0, 10],
      held: 3.5,
      a: true,
      b: true,
    });
  },
};
P['gear:sextons-ledger'] = {
  says: 'Where a Named enemy dies it leaves a fresh grave and a lit candle.',
  holds: () => {
    const dies = (skill: SkillId, rest: object) => {
      const l = lab([own(skill)], rest);
      const strong = l.dummy(6, 3, { hp: 5e5 });
      const plain = l.dummy(-9, -9, { hp: 10 });
      l.go(2);
      // (With no Last Words, the Deathwatch Helm names what hurts you.)
      l.hurt(strong, 1);
      const named = l.named(strong);
      l.w.kill(l.idx(plain));
      l.go(0.1);
      const none = l.ground('grave').length + l.ground('candle').length;
      l.w.kill(l.idx(strong));
      l.go(0.1);
      const g = l.ground('grave');
      const c = l.ground('candle');
      return {
        named,
        none,
        graves: g.length,
        candles: c.length,
        at:
          g[0] && c[0]
            ? Math.hypot(g[0].x - 6, g[0].z - 3) + Math.hypot(c[0].x - 6, c[0].z - 3)
            : -1,
        lit: c[0]?.state ?? null,
      };
    };
    expect(dies(WORDS, {})).toEqual({
      named: true,
      none: 0,
      graves: 0,
      candles: 0,
      at: -1,
      lit: null,
    });
    const left = { named: true, none: 0, graves: 1, candles: 1, at: 0, lit: 'candlelight' };
    expect(dies(WORDS, wear('sextons-ledger'))).toEqual(left);
    expect(dies(ARC, wear('sextons-ledger', 'deathwatch-helm'))).toEqual(left);
    expect(dies(ARC, wear('sextons-ledger'))).toMatchObject({
      named: false,
      graves: 0,
      candles: 0,
    });
  },
};
P['gear:sextons-ledger:cost'] = {
  says: 'The Named drop no shard of their own.',
  holds: () => {
    const drops = (rest: object) => {
      const l = lab([own(WORDS)], rest);
      const strong = l.dummy(6, 3, { hp: 5e5 });
      const plain = l.dummy(-9, -9, { hp: 10 });
      l.go(2);
      expect(l.named(strong)).toBe(true);
      const out: number[] = [];
      for (const id of [plain, strong]) {
        const before = l.w.shards.view.count;
        l.w.kill(l.idx(id));
        out.push(l.w.shards.view.count - before);
      }
      return out;
    };
    expect(drops({})).toEqual([1, 1]);
    expect(drops(wear('sextons-ledger'))).toEqual([1, 0]);
    // The Epitaph Mask's three are its own, and still fall.
    expect(drops(wear('sextons-ledger', 'epitaph-mask'))).toEqual([1, 3]);
  },
};

// ------------------------------------------------------------------- rites ----

P['rite:salt'] = {
  says: 'Ground effects are twice as large and last half as long. Graves, candles and plots cover twice the ground but fade in half the time.',
  holds: () => {
    const salt = { rites: ['salt' as RiteId] };
    const pairs = [
      [candle(1, salt).first, candle(1).first],
      [plots(1, salt).first, plots(1).first],
      [arcGrave(1, salt), arcGrave(1)],
    ] as const;
    for (const [salted, plain] of pairs) {
      // Exactly twice and exactly half: the rite is applied once, not twice.
      expect(salted.r).toBeCloseTo(plain.r * 2, 5);
      expect(salted.life).toBeCloseTo(plain.life / 2, 5);
    }
  },
};
P['rite:open-gate'] = {
  says: 'Twice the dead, twice the shards. Twice as many of the dead rise all night. Each still leaves its one shard, so there are twice as many to gather.',
  holds: () => {
    const night = (rite: RiteId) => {
      const sim = createSim({ seed: 'gate', classId: 'warden', rite });
      const input: RunInput = { moveX: 0, moveZ: 0 };
      const buf: RunEvent[] = [];
      let risen = 0;
      let seen = 0;
      let shards = 0;
      let kills = 0;
      for (let s = 0; s < 60 * 75; s++) {
        while (sim.run.pending) {
          const c = botChoice(sim.run);
          if (!c || sim.run.pending.kind === 'ended') throw new Error('the night ended early');
          sim.run.choose(c);
        }
        const before = sim.w.shards.view.count;
        sim.run.step(botInput(sim.run, input), 1 / 60);
        // Ids are handed out in order, so the highest id seen is how many have risen.
        const v = sim.run.view.enemies;
        for (let i = 0; i < v.count; i++) seen = Math.max(seen, v.id[i]!);
        risen = seen;
        sim.run.drainEvents(buf);
        let k = 0;
        for (const e of buf) if (e.type === 'kill') k++;
        kills += k;
        // Every kill leaves one shard on the ground (some are picked up in the same step).
        if (k > 0) shards += Math.max(0, sim.w.shards.view.count - before);
      }
      const hud = sim.run.hud();
      return { risen, kills, shards, level: hud.level + hud.xp01 };
    };
    const plain = night('mourning');
    const gate = night('open-gate');
    near(gate.risen / plain.risen, 2, 0.2);
    expect(gate.kills).toBeGreaterThan(plain.kills * 1.5);
    // Twice the shards: you level up faster (the dusk line says so).
    expect(gate.level, `${gate.level} / ${plain.level}`).toBeGreaterThan(plain.level);
  },
};
P['rite:mourning'] = {
  says: 'Every elite you kill makes you permanently stronger tonight. Each elite you kill gives every skill 10% more damage and you 10% more life.',
  holds: () => {
    const l = lab([own(ARC), own(BELL)], { rites: ['mourning'] });
    const d = l.dummy(0, 1.6);
    l.go(1);
    expect(l.hits(d, ARC).at(-1)!.amount).toBe(ARC_TUNE.damage);
    expect(l.w.hero.hpMax).toBe(100);
    for (let stack = 1; stack <= 2; stack++) {
      const k = l.dummy(0, 25, { kind: K_KNIGHT });
      l.w.kill(l.idx(k));
      l.go(0.1);
      near(l.w.hero.hpMax, 100 * (1 + 0.1 * stack), 0.0001);
    }
    // The common dead do not count.
    const s = l.dummy(0, 25);
    l.w.kill(l.idx(s));
    l.go(0.1);
    near(l.w.hero.hpMax, 120, 0.0001);
    // Every skill, 10% for each of the two.
    l.go(4.5);
    near(l.hits(d, ARC).at(-1)!.amount, ARC_TUNE.damage * 1.2, 0.5);
    near(l.hits(d, BELL).at(-1)!.amount, 12 * 1.2, 0.5);
  },
};

// -------------------------------------------------- wave 4: Awakened Oaths ----

P['skill:coffin-nails:awakened'] = {
  says: 'Nails fly out in a full ring around you, and every one pins.',
  holds: () => {
    const ring = (oath: OwnedSkill['oath']) => {
      const l = lab([own(NAILS, 6, oath)]);
      const ids: number[] = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ids.push(l.dummy(Math.sin(a) * 1.6, Math.cos(a) * 1.6));
      }
      l.go(0.9);
      expect(l.casts(NAILS).length).toBe(1);
      return { nails: l.count('nail'), pinned: ids.filter((id) => l.pinnedEver(id)).length };
    };
    const plain = ring('oath');
    expect(plain.pinned).toBeLessThan(4);
    const crown = ring('awakened');
    expect(crown.nails).toBeGreaterThanOrEqual(12);
    expect(crown.pinned).toBe(8);
  },
};
P['skill:hearse-wheel:awakened'] = {
  says: 'The wheel never comes back: it rolls on through the yard, glancing off the fence, for four seconds.',
  holds: () => {
    const roll = (oath: OwnedSkill['oath']) => {
      const l = lab([own(WHEEL, 6, oath)]);
      l.dummy(0, 3);
      let first = 0;
      let lastSeen = 0;
      let far = 0;
      let homeward = 0;
      let prev = 0;
      l.go(5, () => {
        for (const a of l.sim.run.view.actors) {
          if (a.part !== 'wheel') continue;
          if (!first) first = a.id;
          if (a.id !== first) continue;
          lastSeen = l.time;
          const d = Math.hypot(a.x - l.w.hero.x, a.z - l.w.hero.z);
          if (d < prev - 0.05 && prev > 4) homeward++;
          prev = d;
          far = Math.max(far, Math.hypot(a.x, a.z));
        }
      });
      const cast = l.casts(WHEEL)[0]!.at;
      return { life: lastSeen - cast, far, homeward };
    };
    const back = roll('oath');
    expect(back.homeward).toBeGreaterThan(5);
    const away = roll('awakened');
    near(away.life, 4, 0.06);
    // Inside the fence the whole way.
    expect(away.far).toBeLessThanOrEqual(27.5);
  },
};
P['skill:passing-bell:awakened'] = {
  says: 'Where the toll stops spreading, it lights three candles.',
  holds: () => {
    const lit = (oath: OwnedSkill['oath']) => {
      const l = lab([own(BELL, 6, oath)]);
      l.dummy(0, 3);
      l.go(2.4);
      expect(l.casts(BELL).length).toBeGreaterThan(0);
      return l.ground('candle');
    };
    expect(lit('oath')).toHaveLength(0);
    const c = lit('awakened');
    expect(c).toHaveLength(3);
    // On the toll's edge, around you.
    const d = c.map((g) => Math.hypot(g.x, g.z));
    for (const r of d) near(r, d[0]!, 0.05);
    expect(d[0]!).toBeGreaterThan(3);
  },
};
P['skill:last-words:awakened'] = {
  says: 'Three enemies are Named at once, and each carve cuts all of them.',
  holds: () => {
    const names = (oath: OwnedSkill['oath']) => {
      const l = lab([own(WORDS, 6, oath)]);
      const ids = [l.dummy(0, 4), l.dummy(2.5, 4), l.dummy(-2.5, 4), l.dummy(0, -5)];
      l.go(2.5);
      const named = ids.filter((id) => l.named(id));
      return { named, cut: named.filter((id) => l.hits(id, WORDS).length > 0).length };
    };
    expect(names('oath').named).toHaveLength(1);
    const roll = names('awakened');
    expect(roll.named).toHaveLength(3);
    expect(roll.cut).toBe(3);
  },
};
P['skill:grasping-plot:awakened'] = {
  says: 'Plots crawl after the thickest crowd until they close.',
  holds: () => {
    const moved = (oath: OwnedSkill['oath']) => {
      const l = lab([own(PLOT, 6, oath)]);
      l.dummy(0, 4);
      l.go(1.1);
      const p = l.ground('plot')[0]!;
      const from = { x: p.x, z: p.z };
      // A crowd stands up to one side of it.
      for (let k = 0; k < 6; k++) l.dummy(5 + (k % 2) * 0.6, 4 + (k - 3) * 0.5);
      l.go(1.2);
      return Math.hypot(p.x - from.x, p.z - from.z) * Math.sign(p.x - from.x || 1);
    };
    expect(Math.abs(moved('oath'))).toBeLessThan(0.05);
    expect(moved('awakened')).toBeGreaterThan(1.5);
  },
};
P['skill:murder-of-ravens:awakened'] = {
  says: 'Each kill by the flock calls another raven for eight seconds, up to twelve.',
  holds: () => {
    const flockSize = (oath: OwnedSkill['oath']) => {
      const l = lab([own(RAVENS, 6, oath)]);
      for (let k = 0; k < 30; k++) {
        const a = (k / 30) * Math.PI * 2;
        l.dummy(Math.sin(a) * (3 + (k % 3)), Math.cos(a) * (3 + (k % 3)), { hp: 1 });
      }
      let most = 0;
      let at = 0;
      l.go(10, () => {
        let n = 0;
        for (const a of l.sim.run.view.actors) if (a.part === 'raven') n++;
        if (n > most) {
          most = n;
          at = l.time;
        }
      });
      const killed = l.events.filter((e) => e.type === 'kill');
      const kills = killed.length;
      // Eight seconds after the last kill the called ravens have gone home.
      const last = killed.length ? killed[killed.length - 1]!.at : at;
      l.go(Math.max(0, last + 8.2 - l.time));
      let after = 0;
      for (const a of l.sim.run.view.actors) if (a.part === 'raven') after++;
      return { most, kills, after };
    };
    const plain = flockSize('oath');
    const feast = flockSize('awakened');
    expect(plain.most).toBeLessThan(12);
    expect(feast.kills).toBeGreaterThan(5);
    expect(feast.most).toBe(12);
    expect(feast.after).toBe(plain.most);
  },
};

// -------------------------------------------------------- Carrion Verdict ----

const VERDICT_ID: SkillId = 'carrion-verdict';

P['skill:carrion-verdict:blurb'] = {
  says: 'The flock carries the name. All the ravens fall on the Named at once, then name the next.',
  holds: () => {
    const l = lab([own(VERDICT_ID, 6)]);
    const first = l.dummy(0, 5, { hp: 3e5 });
    const next = l.dummy(3, 5, { hp: 1e5 });
    l.go(3);
    expect(l.named(first)).toBe(true);
    expect(l.named(next)).toBe(false);
    // At once: one volley lands six blows on the Named inside half a second.
    const blows = l.hits(first, VERDICT_ID).map((h) => h.at);
    const volley = blows.filter((t) => t - blows[0]! < 0.5);
    expect(volley.length).toBe(6);
    l.w.kill(l.idx(first));
    l.go(0.1);
    expect(l.named(next)).toBe(true);
  },
};
P['skill:carrion-verdict:use:named'] = {
  says: 'The whole flock dives at the Named together. When it dies, the next is Named at once.',
  holds: () => {
    const l = lab([own(VERDICT_ID, 6)]);
    const first = l.dummy(0, 5, { hp: 3e5 });
    const next = l.dummy(-3, 6, { hp: 1e5 });
    l.go(3);
    l.w.kill(l.idx(first));
    const killedAt = l.time;
    l.go(1.2);
    expect(l.chained('carrion-call')).toBe(true);
    const named = l.events.find(
      (e) => e.type === 'state' && e.state === 'named' && e.at > killedAt,
    );
    expect(named).toBeDefined();
    expect(named!.at - killedAt).toBeLessThan(0.1);
    // And the flock turns to it at once.
    expect(l.hits(next, VERDICT_ID)[0]!.at - killedAt).toBeLessThan(0.8);
  },
};
P['skill:carrion-verdict:use:pinned'] = {
  says: 'The ravens hit the Pinned three times as hard.',
  holds: () => {
    const blow = (pinned: boolean) => {
      const l = lab([own(VERDICT_ID, 6)]);
      const d = l.dummy(0, 5);
      if (pinned) l.pin(d);
      l.go(3);
      return l.hits(d, VERDICT_ID)[0]!.amount;
    };
    near(blow(true), blow(false) * 3, 0.05);
  },
};

// --------------------------------------------------------- Breaking Wheel ----

const BREAKING_ID: SkillId = 'breaking-wheel';

P['skill:breaking-wheel:blurb'] = {
  says: 'A wheel studded with coffin nails. It flings nails as it rolls out, then rolls back over what it pinned.',
  holds: () => {
    const l = lab([own(BREAKING_ID, 6)]);
    l.dummy(0, 4);
    // Beside the wheel's path, out of its own reach: only a flung nail can pin it.
    const side = l.dummy(3.5, 6);
    l.go(2.4);
    expect(l.count('nail')).toBeGreaterThan(4);
    expect(l.pinnedEver(side)).toBe(true);
    expect(l.events.some((e) => e.type === 'cast' && e.skill === BREAKING_ID)).toBe(true);
  },
};
P['skill:breaking-wheel:use:pinned'] = {
  says: 'On the way back the wheel hits the Pinned three times as hard and breaks the pin.',
  holds: () => {
    const l = lab([own(BREAKING_ID, 6)]);
    const free = l.dummy(0, 4);
    const held = l.dummy(0, 7);
    l.pin(held);
    l.go(4.5);
    const first = l.casts(BREAKING_ID)[0]!.at;
    // Out, the wheel rolls past the Pinned untouched; back, it breaks them.
    const back = l.hits(held, BREAKING_ID);
    expect(back[0]!.at - first).toBeGreaterThan(1);
    // The first roll over the free one, before any nail pinned it, is the plain blow.
    const plainBlow = l.hits(free, BREAKING_ID)[0]!.amount;
    near(back[0]!.amount, plainBlow * 3, 0.02);
    expect(l.chained('nailed-and-broken')).toBe(true);
    // And the pin is broken: the next blow on it is a plain one.
    expect(back[1]!.amount).toBeLessThan(plainBlow * 1.05);
  },
};

// ---------------------------------------------------------- Unmarked Grave ----

const PIT_ID: SkillId = 'unmarked-grave';

/** A crowd of five here and four over there: where do the pits open? */
function pits(rank: number, o: { weak?: number } = {}) {
  const l = lab([own(PIT_ID, rank)]);
  const crowd: number[] = [];
  for (let k = 0; k < 5; k++) crowd.push(l.dummy(5 + (k % 2) * 0.5, (k - 2) * 0.5));
  const lone = l.dummy(-5, 0);
  for (let k = 0; k < 3; k++) l.dummy(-5.5 - (k % 2) * 0.5, (k - 1) * 0.6);
  const weak = o.weak !== undefined ? l.dummy(5.2, 0.2, { hp01: o.weak }) : -1;
  const spots = new Map<number, { x: number; z: number }>();
  l.go(1.5, () => {
    for (const a of l.sim.run.view.actors)
      if (a.part === 'pit') spots.set(a.id, { x: a.x, z: a.z });
  });
  return { l, crowd, lone, weak, spots: [...spots.values()] };
}

P['skill:unmarked-grave:blurb'] = {
  says: 'A pit opens under the thickest part of the horde, drags the dead in and swallows the weak.',
  holds: () => {
    const { spots } = pits(1);
    expect(spots).toHaveLength(1);
    expect(spots[0]!.x).toBeGreaterThan(4);
    // Drags: one of the dead loose at its edge is pulled toward its mouth.
    const l = lab([own(PIT_ID)]);
    for (let k = 0; k < 4; k++) l.dummy(5, (k - 1.5) * 0.4);
    const loose = l.dummy(7.2, 0, { loose: true });
    const strong = l.dummy(5, 0.9, { hp01: 0.6 });
    const weak = l.dummy(5, -0.9, { hp01: 0.2 });
    l.go(3);
    expect(l.pos(loose).x).toBeLessThan(6.6);
    expect(l.alive(weak)).toBe(false);
    expect(l.alive(strong)).toBe(true);
  },
};
P['skill:unmarked-grave:rank2'] = {
  says: 'The pit opens more often',
  holds: () => {
    const gap = (rank: number) => {
      const l = lab([own(PIT_ID, rank)]);
      for (let k = 0; k < 4; k++) l.dummy(5, k * 0.5);
      l.go(20);
      return castGap(l, PIT_ID);
    };
    expect(gap(2)).toBeLessThan(gap(1) * 0.8);
  },
};
P['skill:unmarked-grave:rank3'] = {
  says: 'The pit is 30% wider',
  holds: () => {
    const wide = (rank: number) => {
      const { l } = pits(rank);
      return l.scale.get('pit')!;
    };
    near(wide(3), wide(2) * 1.3, 0.01);
  },
};
P['skill:unmarked-grave:rank4'] = {
  says: 'The pit swallows anything under half its life, up from a third',
  holds: () => {
    expect(pits(3, { weak: 0.4 }).weak).toBeGreaterThan(0);
    const third = pits(3, { weak: 0.4 });
    third.l.go(2);
    expect(third.l.alive(third.weak)).toBe(true);
    const half = pits(4, { weak: 0.4 });
    half.l.go(2);
    expect(half.l.alive(half.weak)).toBe(false);
  },
};
P['skill:unmarked-grave:rank5'] = {
  says: 'Two pits open at once',
  holds: () => {
    expect(pits(4).spots).toHaveLength(1);
    const two = pits(5).spots;
    expect(two).toHaveLength(2);
    expect(Math.hypot(two[0]!.x - two[1]!.x, two[0]!.z - two[1]!.z)).toBeGreaterThan(6);
  },
};

// -------------------------------------------------------------- Deathwatch ----

const WATCH_ID: SkillId = 'deathwatch';

/** Bites on one Grave Knight held at `hp01`, and the gap between them. */
function bites(rank: number, hp01: number) {
  const l = lab([own(WATCH_ID, rank)]);
  const knight = l.dummy(0, 6, { kind: K_KNIGHT, hp: 1e6, hp01 });
  // Hold its life where the test put it, so the clock reads one weakness the whole time.
  l.go(8, () => {
    const i = l.idx(knight);
    l.w.en.hp[i] = l.w.en.hpMax[i]! * hp01;
    l.w.en.view.hp01[i] = hp01;
  });
  const h = l.hits(knight, WATCH_ID).filter((e) => e.at > 3);
  expect(h.length).toBeGreaterThan(2);
  return { l, knight, first: h[0]!.amount, gap: (h.at(-1)!.at - h[0]!.at) / (h.length - 1) };
}

P['skill:deathwatch:blurb'] = {
  says: 'A swarm of beetles hunts the nearest elite. The weaker it gets, the faster they tick and bite.',
  holds: () => {
    const l = lab([own(WATCH_ID)]);
    const common = l.dummy(0, 2);
    const knight = l.dummy(0, 12, { kind: K_KNIGHT, hp: 1e6 });
    l.go(6);
    expect(l.hits(knight, WATCH_ID).length).toBeGreaterThan(0);
    expect(l.hits(common, WATCH_ID)).toHaveLength(0);
    // Every bite is a tick of its clock (the cast the audio plays).
    expect(l.casts(WATCH_ID).length).toBe(l.hits(knight, WATCH_ID).length);
    expect(bites(1, 0.3).gap).toBeLessThan(bites(1, 1).gap * 0.6);
  },
};
P['skill:deathwatch:rank2'] = {
  says: '40% more damage',
  holds: () => near(bites(2, 1).first, bites(1, 1).first * 1.4, 0.02),
};
P['skill:deathwatch:rank3'] = {
  says: 'A second swarm, for the next elite or the crowd',
  holds: () => {
    const swarms = (rank: number) => {
      const l = lab([own(WATCH_ID, rank)]);
      const a = l.dummy(0, 6, { kind: K_KNIGHT, hp: 1e6 });
      const b = l.dummy(0, -6, { kind: K_KNIGHT, hp: 1e6 });
      l.go(6);
      return {
        n: l.count('swarm'),
        both: l.hits(a, WATCH_ID).length > 0 && l.hits(b, WATCH_ID).length > 0,
      };
    };
    expect(swarms(2)).toEqual({ n: 1, both: false });
    expect(swarms(3)).toEqual({ n: 2, both: true });
    // With no second elite, the second swarm takes the crowd.
    const l = lab([own(WATCH_ID, 3)]);
    l.dummy(0, 6, { kind: K_KNIGHT, hp: 1e6 });
    const crowd = [l.dummy(-5, -2), l.dummy(-5.5, -2), l.dummy(-5, -2.5)];
    l.go(6);
    expect(crowd.some((id) => l.hits(id, WATCH_ID).length > 0)).toBe(true);
  },
};
P['skill:deathwatch:rank4'] = {
  says: '40% more damage',
  holds: () => near(bites(4, 1).first, bites(3, 1).first * 1.4, 0.02),
};
P['skill:deathwatch:rank5'] = {
  says: 'The swarm bites twice as fast when the elite is below half life',
  holds: () => {
    near(bites(5, 0.4).gap, bites(4, 0.4).gap * 0.5, 0.06);
    near(bites(5, 0.7).gap, bites(4, 0.7).gap, 0.06);
  },
};

// ------------------------------------------------------- wave 4: rites ----

P['rite:quiet-hour'] = {
  says: 'Skills come round much faster, but shards fade if you leave them. Every skill waits 30% less between casts. A shard left lying for 8 seconds fades away.',
  holds: () => {
    const gap = (rites: RiteId[]) => {
      const l = lab([own(NAILS)], { rites });
      l.dummy(0, 10);
      l.go(8);
      return castGap(l, NAILS);
    };
    near(gap(['quiet-hour']), gap([]) * 0.7, 0.04);
    const left = (rites: RiteId[]) => {
      const l = lab([], { rites });
      const d = l.dummy(0, 15, { hp: 1 });
      l.w.kill(l.idx(d));
      l.go(7.5);
      const before = l.w.shards.view.count;
      l.go(1);
      return [before, l.w.shards.view.count];
    };
    expect(left([])).toEqual([1, 1]);
    expect(left(['quiet-hour'])).toEqual([1, 0]);
  },
};
P['rite:bound-dead'] = {
  says: 'The marked dead break easily. The unmarked are harder to kill. The Pinned, the Named and the dead in candlelight take 30% more damage. Every other enemy takes 15% less.',
  holds: () => {
    const taken = (rites: RiteId[], mark: 'pinned' | 'lit' | null) => {
      const l = lab(mark === 'lit' ? [own(CANDLES)] : [], { rites });
      const d = l.dummy(0, 0.5);
      if (mark === 'pinned') l.pin(d);
      l.go(mark === 'lit' ? 1.2 : 0.05);
      const i = l.idx(d);
      if (mark === 'lit') expect(l.w.en.view.states[i]! & STATE_BIT.candlelight).not.toBe(0);
      const before = l.lost(d);
      l.w.hit(i, 100, null);
      return l.lost(d) - before;
    };
    near(taken([], null), 100, 0.001);
    near(taken(['bound-dead'], null), 85, 0.001);
    near(taken(['bound-dead'], 'pinned'), 130, 0.001);
    near(taken(['bound-dead'], 'lit'), 130, 0.001);
  },
};

// ------------------------------------------------------------ the contract ----

/** Every line of card copy in content, by the key its promise is filed under. */
function contentLines(): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of Object.values(SKILLS)) {
    out.set(`skill:${s.id}:blurb`, s.blurb);
    s.ranks.forEach((text, k) => {
      out.set(`skill:${s.id}:rank${k + 2}`, text);
    });
    if (s.oath) out.set(`skill:${s.id}:oath`, s.oath.text);
    if (s.awakened) out.set(`skill:${s.id}:awakened`, s.awakened.text);
    for (const [state, text] of Object.entries(s.useText)) {
      if (text) out.set(`skill:${s.id}:use:${state}`, text);
    }
  }
  for (const k of Object.values(KEEPSAKES)) {
    k.ranks.forEach((text, r) => {
      out.set(`keepsake:${k.id}:${r + 1}`, text);
    });
  }
  for (const id of GEAR_IDS) {
    out.set(`gear:${id}`, GEAR[id].text);
    const cost = GEAR[id].cost;
    if (cost) out.set(`gear:${id}:cost`, cost);
  }
  for (const r of Object.values(RITES)) out.set(`rite:${r.id}`, `${r.rule} ${r.detail}`);
  return out;
}

describe('card text is a promise', () => {
  const lines = contentLines();

  it('every card in content has a promise, and every promise a card', () => {
    expect([...lines.keys()].sort()).toEqual(Object.keys(P).sort());
  });

  for (const [key, text] of lines) {
    const p = P[key];
    if (!p) continue;
    it(`${key}: ${text}`, () => {
      expect(text).toBe(p.says);
      p.holds();
    });
  }

  it('each chain has a use line on the skill that cashes the state in', () => {
    // (content.test.ts holds CHAINS to leaves/uses; here: the line the player reads exists.)
    for (const s of Object.values(SKILLS)) {
      for (const state of s.uses) expect(s.useText[state], `${s.id} ${state}`).toBeTruthy();
    }
  });
});

describe('the union and the vow say what they do', () => {
  const both: BuildState = {
    ...lab([own(BELL, 6, 'oath'), own(PALL, 6, 'awakened'), own(CHOIR)]).sim.run.build,
  };

  it('the union card names what it gives up, and the Choir note is true', () => {
    const text = unionText(MARCH, both);
    expect(text.body).toContain('It is a Bone skill: the Ossuary Choir does not repeat its toll.');
    expect(text.body).toContain(SKILLS[BELL].oath!.name);
    expect(text.body).toContain(SKILLS[PALL].awakened!.name);
    // True in the sim: with the Choir, the march's own hits are the same; the Choir only adds
    // its solo toll, under its own name.
    const hits = (skills: OwnedSkill[]) => {
      const l = lab(skills);
      const far = l.dummy(0, 7.6);
      l.ring();
      l.go(12);
      return { march: l.hits(far, MARCH).length, bell: l.hits(far, BELL).length };
    };
    const alone = hits([march()]);
    const sung = hits([march(), own(CHOIR, 5)]);
    expect(sung).toEqual(alone);
    expect(alone.bell).toBe(0);
  });

  it('the union gives up both Oaths: its toll does not knell, stun or push', () => {
    const l = lab([march()]);
    l.ring();
    const low = l.dummy(0, 7.6, { hp01: 0.1, loose: true });
    let stun = 0;
    l.go(12, () => {
      stun = Math.max(stun, l.w.en.stunT[l.idx(low)]!);
    });
    expect(l.hits(low, MARCH).length).toBeGreaterThan(0);
    expect(l.alive(low)).toBe(true);
    expect(stun).toBe(0);
    expect(Math.abs(l.pos(low).z - 7.6)).toBeLessThan(0.1);
  });

  it('the vow card says it takes no slot and says when it has nothing to repeat', () => {
    const card: Card = { id: 'skill:ossuary-choir', kind: 'skill', skill: CHOIR, chainsWith: [] };
    const withCandle = cardText(card, both);
    expect(withCandle.kicker).toContain('Takes no skill slot');
    expect(withCandle.body).not.toContain('You own no Candle skills yet.');
    const none = cardText(card, lab([own(ARC)]).sim.run.build);
    expect(none.body).toContain('You own no Candle skills yet.');
    // And with none, the choir still does something: it tolls alone, under its own name.
    const l = lab([own(ARC), own(CHOIR)]);
    const d = l.dummy(0, 3);
    l.go(8);
    expect(l.hits(d, CHOIR).length).toBeGreaterThan(0);
  });
});
