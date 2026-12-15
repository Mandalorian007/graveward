/**
 * The shape of the night, as tests. Seeded nights are driven by the kiter (run a lap, never turn
 * back) and by the bot, and the dead on screen, the dead alive, the levels, the loose shards and
 * the warden's life are held to the table in docs/design/game-design.md ("The night"). Also here:
 * where the dead rise (just past the edge of the screen), how the warden gets up to speed, and
 * the small rules of the pacing pass (caskets spaced, the rite sworn before the night). The
 * nights themselves are played in pace-night.ts; the danger (thirty-two kiters) is in
 * pace-danger.test.ts and the players who do not look in pace-still.test.ts, so all three run side
 * by side.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { LULL_SCREEN, NIGHT_EVENTS, NIGHT_STAGES } from '../content/night';
import { botChoice, botInput, kiteInput } from './bot';
import { NIGHT } from './director';
import { K_BRUTE, K_SHAMBLER, K_WRAITH, KIND_STATS } from './enemies';
import { BUCKETS, DT, median, mid, type Paced, pace } from './pace-night';
import { nights as play } from './pace-pool';
import { createSim, RELIQUARY_GAP, ritesFor } from './run';
import type { RunInput } from './types';
import { edgeDistance, edgeRange, onScreen, screenReach, VIEW } from './view';
import { HERO, SHARD_GATHER } from './world';
import { ARENA_RADIUS, mapX, mapZ, YARD_HOME_RADIUS } from './yard';

describe('the curve of the night', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
  let kites: Paced[] = [];
  let bots: Paced[] = [];
  // Played once, side by side on worker threads (pace-pool.ts).
  beforeAll(async () => {
    [kites, bots] = await Promise.all([play('kite', SEEDS), play('bot', SEEDS)]);
  }, 900_000);
  const kite = () => kites;
  const bot = () => bots;

  /**
   * Dead on screen (mean over the bucket, median over seeds), least and most. The table in the
   * design doc gives the target; these are the rails either side of what was measured in round
   * 2 (kiter): 17, 49, 53, 56, 60, 67, 78, 82, 92, 112, 140, 176. Round 1 held 25 to 50 through
   * the first three minutes; the on-screen floor is what lifted them.
   */
  const ON: [number, number][] = [
    [10, 28],
    [32, 70],
    [35, 75],
    [38, 80],
    [42, 86],
    [46, 96],
    [54, 110],
    [58, 118],
    [64, 130],
    [78, 160],
    [98, 200],
    [120, 250],
  ];

  /**
   * The table is an ordinary night's. The bot swears the Open Gate (twice the dead, by design) at
   * midnight on some seeds, chosen by its kill count; once the late night thinned the survivors
   * (w12: the burst cap and the late damage ramp, 4 of 8 bot nights alive at 9:00 where 7 were),
   * two Open Gate nights set the median of the last minute alone. They are left out here.
   */
  const ordinary = (nights: Paced[]) => nights.filter((p) => !p.openGate);

  it('has the dead on screen from the first seconds, and more of them every minute', () => {
    for (const nights of [ordinary(kite()), ordinary(bot())]) {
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
    for (const nights of [ordinary(kite()), ordinary(bot())]) {
      for (let b = 3; b < ON.length; b++) {
        const want = NIGHT_STAGES[b - 2]!.alive;
        const alive = mid(nights, (p) => p.alive, b);
        // Lulls, the step in and the killing hold the mean under the stage's count.
        expect(alive, `bucket ${BUCKETS[b]}`).toBeGreaterThanOrEqual(want * 0.5);
        expect(alive, `bucket ${BUCKETS[b]}`).toBeLessThanOrEqual(want * 1.15);
      }
    }
    // The cap holds on every night, the Open Gate's too.
    for (const p of [...kite(), ...bot()]) expect(p.mostAlive).toBeLessThanOrEqual(NIGHT.aliveCap);
  }, 600_000);

  it('gives the kiter a kill in three seconds and a second skill inside fifteen', () => {
    for (const p of kite()) {
      expect(p.firstKill).toBeGreaterThan(0);
      // w13 (fronts): the night opens on one front, and the kiter turns from it into the open
      // side, where nothing rises. A swing (the Arc: 3.2 m) must be carried back into the dead,
      // so it has five seconds; a skill that reaches out still has three.
      expect(p.firstKill).toBeLessThanOrEqual(p.starter === 'gravediggers-arc' ? 5 : 3);
      expect(p.lvl15).toBeGreaterThanOrEqual(2);
      // Wave 9: the early xp table holds minute one to a few hands, so 4 by 1:30 (was 5).
      expect(p.lvl90).toBeGreaterThanOrEqual(4);
    }
  }, 600_000);

  it('keeps the shards coming along', () => {
    // (How many see dawn, and at what level, is held over thirty-two seeds in pace-danger: one
    // set of eight sees 3 to 5 dawns, too few to say.)
    for (const p of kite()) expect(p.mostShards).toBeLessThan(30);
    expect(SHARD_GATHER.most).toBeLessThan(30);
  }, 600_000);

  /**
   * A lull is fewer, not none. The fewest dead in frame during each minute's lull, after 0:20:
   * [worst seed, median seed] for minutes 1 to 5. The worst of eight is an extreme, so it swings:
   * over the six sets of eight in seeds 1 to 48, kiter / bot, the worst ran 20-29 / 19-28,
   * 20-34 / 25-35, 27-35 / 30-37, 23-43 / 25-40 and 37-46 / 31-53, and the floor is the mean less
   * two standard deviations of those. The median of eight holds still: 30-34 / 29-35, 34-38 /
   * 36-39, 38-42 / 39-42, 43-47 / 44-50 and 50-57 / 51-57. (Round 1: six at 1:00.)
   */
  const LULL: [number, number][] = [
    [16, 25],
    [18, 29],
    [25, 35],
    [21, 37],
    [28, 46],
  ];

  it('never empties the screen in a lull: 25 of the dead at minute one, twice that by five', () => {
    for (const nights of [kite(), bot()]) {
      for (let m = 0; m < LULL.length; m++) {
        const got = nights.map((p) => p.lull[m]!).filter((x) => x >= 0);
        expect(got.length, `minute ${m + 1}`).toBeGreaterThanOrEqual(6);
        expect(Math.min(...got), `minute ${m + 1} worst`).toBeGreaterThanOrEqual(LULL[m]![0]);
        expect(median(got), `minute ${m + 1} median`).toBeGreaterThanOrEqual(LULL[m]![1]);
      }
      // And it keeps rising: minutes 6 to 10 never hold fewer in a lull than minute 5 asks.
      for (let m = 5; m < 10; m++) {
        const got = nights.map((p) => p.lull[m]!).filter((x) => x >= 0);
        if (got.length > 0) expect(median(got), `minute ${m + 1}`).toBeGreaterThanOrEqual(50);
      }
    }
  }, 600_000);

  it('holds the plan to the same floor: every stage keeps more in sight than the last', () => {
    for (let i = 1; i < NIGHT_STAGES.length; i++) {
      expect(NIGHT_STAGES[i]!.screen).toBeGreaterThan(NIGHT_STAGES[i - 1]!.screen);
    }
    expect(NIGHT_STAGES[0]!.screen * LULL_SCREEN).toBeGreaterThanOrEqual(25);
    expect(NIGHT_STAGES[4]!.screen * LULL_SCREEN).toBeGreaterThanOrEqual(60);
  });
});

describe('a far larger yard', () => {
  it('shows the same crowd: what is on screen follows the camera, not the fence', () => {
    // Three minutes in a yard of the usual size, and in one seven and a half times the area.
    for (const drive of [kiteInput, botInput]) {
      const small: number[] = [];
      const big: number[] = [];
      const lullSmall: number[] = [];
      const lullBig: number[] = [];
      for (const seed of [1, 2, 3, 4]) {
        const a = pace(seed, drive, { until: 180 });
        const b = pace(seed, drive, { until: 180, yard: ARENA_RADIUS * 2.75 });
        small.push(a.early);
        big.push(b.early);
        lullSmall.push(a.lull[0]!, a.lull[1]!);
        lullBig.push(b.lull[0]!, b.lull[1]!);
      }
      const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
      expect(mean(big) / mean(small)).toBeGreaterThan(0.85);
      expect(mean(big) / mean(small)).toBeLessThan(1.15);
      expect(Math.min(...lullBig)).toBeGreaterThanOrEqual(Math.min(20, Math.min(...lullSmall)));
    }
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

  it('opens with the dead already rising in sight, on the first front', () => {
    // w13 (fronts): a wave on the front, not a ring round you; the night's two rings come late.
    expect(NIGHT_EVENTS[0]!.at).toBeLessThan(1);
    expect(NIGHT_EVENTS[0]!.kind).toBe('wave');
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
    let deep = 0;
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
        // Deep in the frame: more than the rim's depth inside its edge.
        if (Math.hypot(dx, dz) < edgeDistance(Math.atan2(dx, dz)) - NIGHT.rimDepth - 1.5) deep++;
        const edge = edgeDistance(Math.atan2(dx, dz));
        if (Math.hypot(dx, dz) > edge + NIGHT.edgeMax + 1.5) far++;
        sides[Math.floor(((Math.atan2(dx, dz) + Math.PI) / (Math.PI * 2)) * 4) % 4]!++;
      }
    }
    expect(risen).toBeGreaterThan(40);
    // Stand still and the kills empty the screen, so the floor raises the dead in sight, on the
    // rim of the frame (as a ring does). None come up at your feet. A few rise deeper by design
    // (the yard's own open graves).
    expect(shown).toBeGreaterThan(0);
    expect(deep / risen).toBeLessThan(0.1);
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
    // The court's rail half way along its longest wall, more than a slide's reach from either
    // way through (map bearing 30 degrees, east of north-east), pushed straight into.
    const e = Math.cos(Math.PI / 6);
    const n = Math.sin(Math.PI / 6);
    const r = YARD_HOME_RADIUS - 1;
    const { sim, gone } = walk(1, mapX(e, n), mapZ(e, n), { x: mapX(e, n) * r, z: mapZ(e, n) * r });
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
