/**
 * A level-up waits a moment rather than open over a wind-up near the hero or a rise banner
 * (critic w11, problem 6), never longer than `CHOICE_HOLD.cap`.
 */
import { describe, expect, it } from 'vitest';
import { F_ELITE } from './enemies';
import { CHOICE_HOLD, holdChoice, telegraphGap, windupNear } from './hold';
import { createSim } from './run';
import type { Telegraph } from './types';

const DT = 1 / 60;

const tel = (o: Partial<Telegraph>): Telegraph => ({
  id: 1,
  enemyId: 1,
  kind: 'slam',
  x: 0,
  z: 0,
  yaw: 0,
  r: 2,
  arc: 0,
  len: 0,
  t: 0.5,
  grow: 0,
  ...o,
});

describe('the gap to a wind-up', () => {
  it('measures to the edge of a circle, and is 0 inside it', () => {
    expect(telegraphGap(tel({ r: 2 }), 5, 0)).toBeCloseTo(3);
    expect(telegraphGap(tel({ r: 2 }), 1, 0)).toBe(0);
  });
  it('measures to the nearest point of a charge lane', () => {
    const lane = tel({ kind: 'charge', yaw: 0, len: 20, r: 1 });
    // The lane runs along +z: a hero 4 m to the side of its middle is 3 m from its edge.
    expect(telegraphGap(lane, 4, 10)).toBeCloseTo(3);
  });
  it('holds only for wind-ups that have not landed and are near', () => {
    expect(windupNear([tel({ t: 0.5 })], 3, 0)).toBe(true);
    expect(windupNear([tel({ t: 1 })], 3, 0)).toBe(false);
    expect(windupNear([tel({ t: 0.5 })], 40, 0)).toBe(false);
  });
});

describe('holding a choice', () => {
  it('waits for a near wind-up and a fresh rise, up to the cap', () => {
    const near = [tel({})];
    expect(holdChoice(0, near, 3, 0, 1e9)).toBe(true);
    expect(holdChoice(CHOICE_HOLD.cap, near, 3, 0, 1e9)).toBe(false);
    expect(holdChoice(0, [], 0, 0, 0.5)).toBe(true);
    expect(holdChoice(0, [], 0, 0, CHOICE_HOLD.riseRead)).toBe(false);
  });
});

/** A night past its rite with a big shard at the hero's feet: the next steps level him up. */
/** A harmless elite far off, standing in for any elite's id (its wind-ups are what hold). */
function eliteId(sim: ReturnType<typeof owedLevel>): number {
  const en = sim.w.en;
  const i = en.spawn(0, sim.w.hero.x + 60, sim.w.hero.z, 1, 0);
  en.flags[i] = en.flags[i]! | F_ELITE;
  return en.view.id[i]!;
}

function owedLevel() {
  const sim = createSim({ seed: 7, classId: 'warden' });
  while (sim.run.pending?.kind === 'rite')
    sim.run.choose({ kind: 'rite', rite: sim.run.pending.rites[0]! });
  const h = sim.w.hero;
  sim.w.shards.add(h.x, h.z, 50);
  return sim;
}

/** Steps until a level-up is offered; seconds it took, or -1. */
function stepsToLevelUp(sim: ReturnType<typeof createSim>, each?: () => void): number {
  for (let k = 0; k < 600; k++) {
    each?.();
    sim.run.step({ moveX: 0, moveZ: 0 }, DT);
    if (sim.run.pending?.kind === 'level-up') return sim.w.time;
  }
  return -1;
}

describe('a level-up during a wind-up', () => {
  it('opens at once when nothing is winding up', () => {
    const sim = owedLevel();
    const t0 = sim.w.time;
    const at = stepsToLevelUp(sim);
    expect(at).toBeGreaterThan(0);
    expect(at - t0).toBeLessThan(0.5);
  });

  it("does not wait for a common enemy's wind-up", () => {
    const sim = owedLevel();
    const h = sim.w.hero;
    const t0 = sim.w.time;
    const at = stepsToLevelUp(sim, () => {
      if (sim.w.telegraphs.length === 0) sim.w.addTelegraph(0, 'slam', h.x, h.z, 0).r = 2;
      for (const t of sim.w.telegraphs) t.t = 0.5;
    });
    expect(at - t0).toBeLessThan(0.5);
  });

  it("waits while an elite's slam is wound up beside the hero, and opens once it lands", () => {
    const sim = owedLevel();
    const elite = eliteId(sim);
    const h = sim.w.hero;
    const t0 = sim.w.time;
    let slam: Telegraph | null = null;
    const landAt = t0 + 1.2;
    const at = stepsToLevelUp(sim, () => {
      if (sim.w.time < landAt) {
        if (!slam || !sim.w.telegraphs.includes(slam)) {
          slam = sim.w.addTelegraph(elite, 'slam', h.x + 3, h.z, 0);
          slam.r = 2;
        }
        slam.t = 0.5;
      } else if (slam && sim.w.telegraphs.includes(slam)) {
        sim.w.removeTelegraph(slam);
        slam = null;
      }
    });
    expect(at).toBeGreaterThanOrEqual(landAt - 1e-6);
    expect(at - landAt).toBeLessThan(0.25);
  });

  it('never waits longer than the cap', () => {
    const sim = owedLevel();
    const elite = eliteId(sim);
    const h = sim.w.hero;
    const t0 = sim.w.time;
    let slam: Telegraph | null = null;
    const at = stepsToLevelUp(sim, () => {
      if (!slam || !sim.w.telegraphs.includes(slam)) {
        slam = sim.w.addTelegraph(elite, 'slam', h.x, h.z, 0);
        slam.r = 2;
      }
      slam.t = 0.5;
    });
    expect(at).toBeGreaterThan(0);
    expect(at - t0).toBeLessThan(CHOICE_HOLD.cap + 0.5);
    expect(at - t0).toBeGreaterThanOrEqual(CHOICE_HOLD.cap - 0.1);
  });

  it('waits for an elite rise to be read', () => {
    const sim = owedLevel();
    const t0 = sim.w.time;
    sim.w.emit({ type: 'elite-rise', enemyId: 1, kind: 'grave-knight', x: 0, z: 0 });
    const at = stepsToLevelUp(sim);
    expect(at - t0).toBeGreaterThanOrEqual(CHOICE_HOLD.riseRead - 0.05);
  });

  it('holds the same way on every replay', () => {
    const a = owedLevel();
    const b = owedLevel();
    a.w.emit({ type: 'elite-rise', enemyId: 1, kind: 'grave-knight', x: 0, z: 0 });
    b.w.emit({ type: 'elite-rise', enemyId: 1, kind: 'grave-knight', x: 0, z: 0 });
    expect(stepsToLevelUp(a)).toBe(stepsToLevelUp(b));
  });
});
