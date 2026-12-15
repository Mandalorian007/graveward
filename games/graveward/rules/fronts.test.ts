/**
 * Fronts (w13): the dead come from one side at a time, there is always an open side to run to,
 * and a full surround is a rare, warned event. Measured on seeded plain nights (rules/plain.ts).
 *
 * Measured here (plain player, seeds 1-3 in each class, the first four minutes): before fronts,
 * when the dead rose on every side (60% ahead of a walker), a 90-degree way out stood open in 48%
 * of seconds and the player crossed 114 cells of 4 m. With fronts: 79% and 138. The bounds sit
 * between, nearer the new figures. Over whole nights (seeds 1-30, docs/workstreams/rules.md, w13)
 * the way out went from 56% to 77-84% of seconds for the plain player and from 7% to 59-63% for
 * the stats bot.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { FRONTS, NIGHT_EVENTS } from '../content/night';
import { NIGHT, wrapAngle } from './director';
import { PHASE_DYING } from './enemies';
import { plainChooser, plainDriver } from './plain';
import { createSim } from './run';
import type { ClassId, RunInput } from './types';

const DT = 1 / 60;
const SEEDS = [1, 2, 3];
const CLASSES: readonly ClassId[] = ['warden', 'lamplighter', 'ossuarist'];
/** Seconds of each night measured: four minutes, which every plain night lives through. */
const SPAN = 240;

interface Fronted {
  /** Share of seconds with a gap of 90 degrees or more in the ring of the dead within 12 m. */
  escape: number;
  /** Cells of the yard (4 m squares) the hero stood in. */
  cells: number;
  /** Of the trickle that rose (not rings, not the opening), the share in the open side. */
  open: number;
  risen: number;
}

function night(seed: number, classId: ClassId): Fronted {
  const sim = createSim({ seed, classId });
  const drive = plainDriver(seed);
  const choose = plainChooser(seed);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const en = sim.w.en.view;
  const ang = new Float64Array(512);
  const seen = new Set<number>();
  let secs = 0;
  let esc = 0;
  const cells = new Set<number>();
  let risen = 0;
  let open = 0;
  let rings = 0;
  while (sim.w.time < SPAN) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      sim.run.choose(choose(sim.run)!);
      continue;
    }
    sim.run.step(drive(sim.run, input), DT);
    const h = sim.w.hero;
    // Who rose this step, and on which side of the front.
    const ringNow = sim.director.ringsRaised !== rings;
    rings = sim.director.ringsRaised;
    const v = sim.run.view.enemies;
    for (let i = 0; i < v.count; i++) {
      const id = v.id[i]!;
      if (seen.has(id)) continue;
      seen.add(id);
      if (sim.w.time < 2 || ringNow) continue;
      risen++;
      const a = Math.atan2(v.x[i]! - h.x, v.z[i]! - h.z);
      if (Math.abs(wrapAngle(a - sim.director.openCentre)) < FRONTS.open / 2 - 0.15) open++;
    }
    if (Math.floor(sim.w.time) === Math.floor(sim.w.time - DT)) continue;
    let n = 0;
    for (let i = 0; i < en.count; i++) {
      if (en.phase[i] === PHASE_DYING) continue;
      const dx = en.x[i]! - h.x;
      const dz = en.z[i]! - h.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 144 || d2 < 1e-6 || n >= ang.length) continue;
      ang[n++] = Math.atan2(dx, dz);
    }
    secs++;
    let gap = Math.PI * 2;
    if (n >= 2) {
      const a = ang.subarray(0, n).sort();
      gap = a[0]! + Math.PI * 2 - a[n - 1]!;
      for (let k = 1; k < n; k++) gap = Math.max(gap, a[k]! - a[k - 1]!);
    }
    if (gap >= Math.PI / 2) esc++;
    cells.add(Math.floor(h.x / 4) * 1000 + Math.floor(h.z / 4));
  }
  return { escape: esc / secs, cells: cells.size, open: open / risen, risen };
}

describe('fronts', () => {
  let all: Fronted[] = [];
  beforeAll(() => {
    all = CLASSES.flatMap((c) => SEEDS.map((s) => night(s, c)));
  }, 600_000);
  const mean = (f: (n: Fronted) => number) => all.reduce((s, n) => s + f(n), 0) / all.length;

  it('leaves a way out: a gap of 90 degrees in the ring round you most seconds', () => {
    expect(mean((n) => n.escape)).toBeGreaterThan(0.7);
  }, 600_000);

  it('moves the plain player round the yard', () => {
    expect(mean((n) => n.cells)).toBeGreaterThan(125);
  }, 600_000);

  it('raises nothing new on the open side', () => {
    for (const n of all) expect(n.risen).toBeGreaterThan(50);
    // A rise near the fence is pulled in, and a pack spreads a little: a few, not a side.
    expect(mean((n) => n.open)).toBeLessThan(0.03);
  }, 600_000);
});

describe('surrounds', () => {
  it('are rare and late: at most two a night, after five minutes', () => {
    const rings = NIGHT_EVENTS.filter((e) => e.kind === 'ring');
    expect(rings.length).toBeLessThanOrEqual(2);
    for (const r of rings) expect(r.at).toBeGreaterThan(300);
  });

  it('are marked on the ground for two seconds, then rise at the marks', () => {
    const at = NIGHT_EVENTS.find((e) => e.kind === 'ring')!.at;
    const sim = createSim({ seed: 4, classId: 'warden' });
    const input: RunInput = { moveX: 0, moveZ: 0 };
    let marked = 0;
    let markedAt = -1;
    while (sim.w.time < at + FRONTS.warn + 1) {
      const p = sim.run.pending;
      if (p?.kind === 'ended') break;
      if (p) {
        sim.run.choose(plainChooser(4)(sim.run)!);
        continue;
      }
      sim.w.hero.hp = sim.w.hero.hpMax;
      sim.run.step(input, DT);
      let rise = 0;
      for (const t of sim.w.telegraphs) if (t.kind === 'rise') rise++;
      if (rise >= FRONTS.warnMarks && markedAt < 0) markedAt = sim.w.time;
      marked = Math.max(marked, rise);
    }
    expect(marked).toBeGreaterThanOrEqual(FRONTS.warnMarks);
    expect(markedAt).toBeGreaterThanOrEqual(at);
    expect(markedAt).toBeLessThan(at + 0.1);
    expect(sim.director.ringsRaised).toBe(1);
    expect(NIGHT.dawn).toBeGreaterThan(at);
  }, 120_000);
});
