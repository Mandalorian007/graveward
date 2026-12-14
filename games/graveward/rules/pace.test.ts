/**
 * The shape of the night, as tests. Seeded nights are driven by the kiter (run a lap, never turn
 * back) and by the bot, and the dead on screen, the dead alive, the levels, the loose shards and
 * the warden's life are held to the table in docs/design/game-design.md ("The night"). Also here:
 * where the dead rise (just past the edge of the screen), how the warden gets up to speed, and
 * the small rules of the pacing pass (caskets spaced, the rite sworn before the night).
 */
import { describe, expect, it } from 'vitest';
import { NIGHT_EVENTS, NIGHT_STAGES } from '../content/night';
import { botChoice, botInput, kiteInput } from './bot';
import { NIGHT } from './director';
import { K_BRUTE, K_SHAMBLER, K_WRAITH, KIND_STATS, PHASE_DYING } from './enemies';
import { createSim, RELIQUARY_GAP, ritesFor } from './run';
import type { Run, RunInput } from './types';
import { edgeDistance, edgeRange, onScreen, screenReach, VIEW } from './view';
import { HERO, SHARD_GATHER } from './world';
import { YARD_HOME_RADIUS } from './yard';

const DT = 1 / 60;
/** Bucket starts in seconds; the last bucket ends at dawn. */
const BUCKETS = [0, 10, 30, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600];

interface Paced {
  end: number;
  /** Per bucket: mean dead on screen, mean dead alive, most on screen, least life (0..1). */
  on: number[];
  alive: number[];
  peak: number[];
  low: number[];
  /** Level at 15 s, 90 s and dawn (0 when the night ended first). */
  lvl15: number;
  lvl90: number;
  lvl600: number;
  firstKill: number;
  mostShards: number;
  mostAlive: number;
}

function pace(seed: number, drive: (run: Run, out: RunInput) => RunInput): Paced {
  const sim = createSim({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const n = BUCKETS.length - 1;
  const sum = { on: new Array<number>(n).fill(0), alive: new Array<number>(n).fill(0) };
  const count = new Array<number>(n).fill(0);
  const out: Paced = {
    end: 0,
    on: [],
    alive: [],
    peak: new Array<number>(n).fill(0),
    low: new Array<number>(n).fill(1),
    lvl15: 0,
    lvl90: 0,
    lvl600: 0,
    firstKill: -1,
    mostShards: 0,
    mostAlive: 0,
  };
  let next = 0.5;
  let b = 0;
  while (sim.w.time < NIGHT.dawn - 0.5) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      const c = botChoice(sim.run);
      if (!c) throw new Error('the bot has no answer');
      sim.run.choose(c);
      continue;
    }
    sim.run.step(drive(sim.run, input), DT);
    const t = sim.w.time;
    const hud = sim.run.hud();
    while (b + 1 < n && t >= BUCKETS[b + 1]!) b++;
    out.low[b] = Math.min(out.low[b]!, hud.hp01);
    if (out.firstKill < 0 && hud.kills > 0) out.firstKill = t;
    if (t <= 15) out.lvl15 = hud.level;
    if (t <= 90) out.lvl90 = hud.level;
    if (t < next) continue;
    next += 1;
    const v = sim.run.view;
    const e = v.enemies;
    let alive = 0;
    let on = 0;
    for (let i = 0; i < e.count; i++) {
      if (e.phase[i] === PHASE_DYING) continue;
      alive++;
      if (onScreen(e.x[i]! - v.hero.x, e.z[i]! - v.hero.z)) on++;
    }
    sum.on[b]! += on;
    sum.alive[b]! += alive;
    count[b]!++;
    out.peak[b] = Math.max(out.peak[b]!, on);
    out.mostShards = Math.max(out.mostShards, v.shards.count);
    out.mostAlive = Math.max(out.mostAlive, e.count);
  }
  out.end = sim.w.time;
  if (out.end < 15) out.lvl15 = 0;
  if (out.end < 90) out.lvl90 = 0;
  if (out.end >= NIGHT.dawn - 1) out.lvl600 = sim.run.hud().level;
  for (let i = 0; i < n; i++) {
    out.on.push(count[i]! > 0 ? sum.on[i]! / count[i]! : -1);
    out.alive.push(count[i]! > 0 ? sum.alive[i]! / count[i]! : -1);
  }
  return out;
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
/** The median over the nights that played the whole bucket. */
function mid(nights: Paced[], pick: (p: Paced) => number[], b: number): number {
  const got = nights.filter((p) => p.end >= BUCKETS[b + 1]! - 1).map((p) => pick(p)[b]!);
  return got.length > 0 ? median(got) : -1;
}

describe('the curve of the night', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
  let kiters: Paced[] = [];
  let bots: Paced[] = [];
  const kite = () => {
    if (kiters.length === 0) kiters = SEEDS.map((s) => pace(s, kiteInput));
    return kiters;
  };
  const bot = () => {
    if (bots.length === 0) bots = SEEDS.map((s) => pace(s, botInput));
    return bots;
  };

  /**
   * Dead on screen (mean over the bucket, median over seeds), least and most. The table in the
   * design doc gives the target; these are the rails either side of what was measured (kiter /
   * bot): 14/17, 25/30, 24/26, 33/36, 38/38, 44/49, 51/60, 67/77, 93/97, 118/117, 179/165,
   * 188/202.
   */
  const ON: [number, number][] = [
    [9, 26],
    [17, 42],
    [16, 40],
    [24, 52],
    [27, 58],
    [32, 72],
    [38, 88],
    [48, 110],
    [64, 135],
    [80, 170],
    [105, 235],
    [120, 260],
  ];

  it('has the dead on screen from the first seconds, and more of them every minute', () => {
    for (const nights of [kite(), bot()]) {
      const on = ON.map((_, b) => mid(nights, (p) => p.on, b));
      for (let b = 0; b < ON.length; b++) {
        expect(on[b], `bucket ${BUCKETS[b]}`).toBeGreaterThanOrEqual(ON[b]![0]);
        expect(on[b], `bucket ${BUCKETS[b]}`).toBeLessThanOrEqual(ON[b]![1]);
      }
      // From the second minute on, each minute holds more than the one before.
      for (let b = 4; b < ON.length; b++)
        expect(on[b], `bucket ${BUCKETS[b]}`).toBeGreaterThan(on[b - 1]!);
      // No seed starts in an empty yard: every one has the dead on screen in the first ten seconds.
      for (const p of nights) expect(p.on[0]).toBeGreaterThanOrEqual(8);
    }
  }, 600_000);

  it('keeps the dead alive near the count the stage asks for, and under the cap', () => {
    for (const nights of [kite(), bot()]) {
      for (let b = 3; b < ON.length; b++) {
        const want = NIGHT_STAGES[b - 2]!.alive;
        const alive = mid(nights, (p) => p.alive, b);
        // Lulls, the step in and the killing hold the mean under the stage's count.
        expect(alive, `bucket ${BUCKETS[b]}`).toBeGreaterThanOrEqual(want * 0.5);
        expect(alive, `bucket ${BUCKETS[b]}`).toBeLessThanOrEqual(want * 1.15);
      }
      for (const p of nights) expect(p.mostAlive).toBeLessThanOrEqual(NIGHT.aliveCap);
    }
  }, 600_000);

  it('gives the kiter a kill in three seconds and a second skill inside fifteen', () => {
    for (const p of kite()) {
      expect(p.firstKill).toBeGreaterThan(0);
      expect(p.firstKill).toBeLessThanOrEqual(3);
      expect(p.lvl15).toBeGreaterThanOrEqual(2);
      expect(p.lvl90).toBeGreaterThanOrEqual(5);
    }
  }, 600_000);

  it('brings the kiter to level 22 or more by dawn, with the shards coming along', () => {
    const dawn = kite().filter((p) => p.lvl600 > 0);
    // Measured: 5 of 8 kiters see 10:00 (they never use a font), at levels 23 to 27.
    expect(dawn.length).toBeGreaterThanOrEqual(4);
    expect(median(dawn.map((p) => p.lvl600))).toBeGreaterThanOrEqual(22);
    for (const p of kite()) expect(p.mostShards).toBeLessThan(30);
    expect(SHARD_GATHER.most).toBeLessThan(30);
  }, 600_000);

  it('costs the kiter life in every minute from the second to the sixth', () => {
    const nights = kite();
    for (let b = 3; b <= 8; b++) {
      const low = mid(nights, (p) => p.low, b);
      expect(low, `bucket ${BUCKETS[b]}`).toBeLessThan(0.99);
    }
    // And the middle of the night bites: somewhere in minutes 3 to 7 the median kiter is under 85%.
    const deepest = Math.min(...[4, 5, 6, 7, 8].map((b) => mid(nights, (p) => p.low, b)));
    expect(deepest).toBeLessThan(0.85);
    // Not held yet: from minute seven a build strong enough to be alive is rarely touched (the
    // median kiter keeps 93 to 100% of its life). See docs/workstreams/rules.md, "Still wrong".
  }, 600_000);
});

describe('the plan of the night', () => {
  it('has ten stages that only grow, and something set for every minute', () => {
    expect(NIGHT_STAGES.length).toBe(10);
    for (let i = 1; i < NIGHT_STAGES.length; i++) {
      expect(NIGHT_STAGES[i]!.alive).toBeGreaterThan(NIGHT_STAGES[i - 1]!.alive);
      expect(NIGHT_STAGES[i]!.wraith).toBeGreaterThanOrEqual(NIGHT_STAGES[i - 1]!.wraith);
    }
    for (let m = 0; m < 10; m++) {
      const here = NIGHT_EVENTS.filter((e) => e.at >= m * 60 && e.at < (m + 1) * 60);
      const knight = m >= 2 && (m * 60 - NIGHT.firstElite) % NIGHT.eliteEvery < 60;
      expect(here.length + (knight ? 1 : 0), `minute ${m}`).toBeGreaterThanOrEqual(1);
    }
    expect(NIGHT_STAGES[9]!.alive).toBeLessThan(NIGHT.aliveCap);
  });

  it('opens with a ring of the dead already rising round the warden', () => {
    expect(NIGHT_EVENTS[0]!.at).toBeLessThan(1);
    expect(NIGHT_EVENTS[0]!.kind).toBe('ring');
    const sim = createSim({ seed: 3, classId: 'warden', rite: ritesFor(3)[0] });
    for (let f = 0; f < 3 * 60; f++) sim.run.step({ moveX: 0, moveZ: 0 }, DT);
    const v = sim.run.view;
    let on = 0;
    for (let i = 0; i < v.enemies.count; i++) {
      if (onScreen(v.enemies.x[i]! - v.hero.x, v.enemies.z[i]! - v.hero.z)) on++;
    }
    expect(on).toBeGreaterThanOrEqual(8);
  });

  it('makes the first dead fodder: slower than the warden, and soft-handed', () => {
    const walk = KIND_STATS[K_SHAMBLER]!;
    expect(walk.speed).toBeLessThan(HERO.speed * 0.5);
    expect(walk.dmg * NIGHT.softStart).toBeLessThan(2);
    // The wraith is the one that catches a runner; the brute never does.
    expect(KIND_STATS[K_WRAITH]!.speed).toBeGreaterThan(HERO.speed * 0.85);
    expect(KIND_STATS[K_WRAITH]!.speed * (1 + NIGHT.speedRamp)).toBeGreaterThan(HERO.speed);
    expect(KIND_STATS[K_BRUTE]!.speed).toBeLessThan(walk.speed);
  });
});

describe('where the dead rise', () => {
  it('the screen the rules know is the one the camera shows', () => {
    // Straight down-screen the edge is near; up-screen it is far; the corners are farthest.
    const r = edgeRange();
    expect(r.min).toBeGreaterThan(6);
    expect(r.min).toBeLessThan(9);
    expect(r.max).toBeGreaterThan(20);
    expect(r.max).toBeLessThan(26);
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const d = edgeDistance(a);
      expect(screenReach(Math.sin(a) * (d - 0.3), Math.cos(a) * (d - 0.3))).toBeLessThanOrEqual(1);
      expect(screenReach(Math.sin(a) * (d + 0.3), Math.cos(a) * (d + 0.3))).toBeGreaterThan(1);
    }
    expect(VIEW.aspect).toBeCloseTo(667 / 375, 2);
  });

  it('the crowd rises off screen, close to its edge, on every side', () => {
    const sim = createSim({ seed: 11, classId: 'warden', rite: ritesFor(11)[0] });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const sides = [0, 0, 0, 0];
    let risen = 0;
    let shown = 0;
    let far = 0;
    const seen = new Set<number>();
    // Stand in the middle until 0:50. The opening ring rises on screen by design and is left out.
    while (sim.w.time < 50) {
      const p = sim.run.pending;
      if (p) {
        const c = botChoice(sim.run);
        if (!c) break;
        sim.run.choose(c);
        continue;
      }
      sim.w.hero.hp = sim.w.hero.hpMax;
      sim.run.step(input, DT);
      const v = sim.run.view;
      const e = v.enemies;
      for (let i = 0; i < e.count; i++) {
        const id = e.id[i]!;
        if (seen.has(id)) continue;
        seen.add(id);
        if (sim.w.time < 1) continue;
        const dx = e.x[i]! - v.hero.x;
        const dz = e.z[i]! - v.hero.z;
        const reach = screenReach(dx, dz);
        risen++;
        if (reach <= 1) shown++;
        const edge = edgeDistance(Math.atan2(dx, dz));
        if (Math.hypot(dx, dz) > edge + NIGHT.edgeMax + 1.5) far++;
        sides[Math.floor(((Math.atan2(dx, dz) + Math.PI) / (Math.PI * 2)) * 4) % 4]!++;
      }
    }
    expect(risen).toBeGreaterThan(40);
    // A few rise on screen by design (the opening ring; the yard's own open graves).
    expect(shown / risen).toBeLessThan(0.3);
    expect(far / risen).toBeLessThan(0.05);
    for (const s of sides) expect(s / risen).toBeGreaterThan(0.1);
  });
});

describe('the warden on foot', () => {
  function walk(seconds: number, moveX: number, moveZ: number, from?: { x: number; z: number }) {
    const sim = createSim({
      seed: 'feet',
      classId: 'warden',
      practice: { skills: [], keepsakes: [], gear: {}, rites: [] },
    });
    if (from) {
      sim.w.hero.x = from.x;
      sim.w.hero.z = from.z;
    }
    const x0 = sim.w.hero.x;
    const z0 = sim.w.hero.z;
    for (let f = 0; f < Math.round(seconds * 60); f++) sim.run.step({ moveX, moveZ }, DT);
    return { sim, gone: Math.hypot(sim.w.hero.x - x0, sim.w.hero.z - z0) };
  }

  it('is up to speed in a tenth of a second, and loses under a stride doing it', () => {
    const tenth = walk(0.1, 1, 0);
    const speed = Math.hypot(tenth.sim.w.hero.vx, tenth.sim.w.hero.vz);
    expect(speed).toBeGreaterThan(HERO.speed * 0.8);
    expect(speed).toBeLessThan(HERO.speed);
    const second = walk(1, 1, 0);
    expect(second.gone).toBeGreaterThan(HERO.speed - 0.3);
    expect(second.gone).toBeLessThan(HERO.speed);
  });

  it('stops within a hand of where the stick was let go', () => {
    const { sim } = walk(1, 0, 1);
    const z = sim.w.hero.z;
    for (let f = 0; f < 30; f++) sim.run.step({ moveX: 0, moveZ: 0 }, DT);
    expect(sim.w.hero.z - z).toBeGreaterThan(0.05);
    expect(sim.w.hero.z - z).toBeLessThan(0.3);
    expect(sim.run.view.hero.moving).toBe(false);
  });

  it('is not walking when the fence has stopped it', () => {
    // The court's edge, on the side where no other district opens off it.
    const { sim, gone } = walk(1, 1, 0, { x: YARD_HOME_RADIUS - 1, z: 0 });
    expect(gone).toBeLessThan(1);
    expect(sim.run.view.hero.moving).toBe(false);
    // Sliding along the rail is still walking.
    for (let f = 0; f < 30; f++) sim.run.step({ moveX: 0.7, moveZ: 0.7 }, DT);
    expect(sim.run.view.hero.moving).toBe(true);
  });

  it('has a yard to run in: seven seconds from the middle to the edge of the court', () => {
    expect(YARD_HOME_RADIUS / HERO.speed).toBeGreaterThanOrEqual(7);
  });
});

describe('small rules of the pacing pass', () => {
  it('swears the rite before the night when one is given', () => {
    const rites = ritesFor('oath');
    expect(rites.length).toBeGreaterThanOrEqual(2);
    expect(ritesFor('oath')).toEqual(rites);
    const asked = createSim({ seed: 'oath', classId: 'warden' });
    const p = asked.run.pending;
    expect(p?.kind).toBe('rite');
    if (p?.kind === 'rite') expect(p.rites).toEqual(rites);
    const sworn = createSim({ seed: 'oath', classId: 'warden', rite: rites[1] });
    expect(sworn.run.pending).toBeNull();
    expect(sworn.run.build.rites).toEqual([rites[1]]);
  });

  it('never opens two caskets within twenty seconds of each other', () => {
    expect(RELIQUARY_GAP).toBeGreaterThanOrEqual(20);
    const sim = createSim({ seed: 5, classId: 'warden', rite: ritesFor(5)[0] });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    const opened: number[] = [];
    sim.w.reliquariesOwed = 3;
    while (sim.w.time < 80) {
      const p = sim.run.pending;
      if (p) {
        if (p.kind === 'ended') break;
        if (p.kind === 'reliquary') opened.push(sim.w.time);
        const c = botChoice(sim.run);
        if (!c) break;
        sim.run.choose(c);
        continue;
      }
      sim.w.hero.hp = sim.w.hero.hpMax;
      sim.run.step(botInput(sim.run, input), DT);
    }
    expect(opened.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < opened.length; i++) {
      expect(opened[i]! - opened[i - 1]!).toBeGreaterThanOrEqual(RELIQUARY_GAP - 0.1);
    }
  });
});
