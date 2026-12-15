/**
 * The window's shape (`Run.setView`): on an upright phone the dead rise just past the edge of the
 * phone's screen, not of a 16:9 one; never told, or told the 16:9 shape, the night is exactly
 * what it always was.
 */
import { describe, expect, it } from 'vitest';
import { botChoice, botInput } from './bot';
import { createSim } from './run';
import type { RunInput, ViewShape } from './types';
import { DEFAULT_VIEW_SHAPE, Footprint, REFERENCE_FOOTPRINT, VIEW } from './view';

const DT = 1 / 60;

/** An upright phone (390x844), framed as the night scene frames it (scenes/framing.ts). */
const PHONE_ASPECT = 390 / 844;
const PHONE: ViewShape = {
  aspect: PHONE_ASPECT,
  pull: 8.5 / (VIEW.dist * Math.tan(VIEW.fov / 2) * PHONE_ASPECT),
};

interface Night {
  /** A fold of every step's enemy positions, the hero, kills and time. */
  print: number;
  kills: number;
  time: number;
  /** Rises "just past the edge" (the director's `edgePoint` with no shift). */
  edgeRises: number;
  /** Of those, how many landed on the phone's screen, and how many of them the fence pulled in. */
  inPhoneView: number;
  fenced: number;
}

/** A bot night of `seconds`, told `shape` (or nothing) at the start. */
function night(seed: number, seconds: number, shape: ViewShape | null): Night {
  const sim = createSim({ seed, classId: 'warden' });
  if (shape) sim.run.setView?.(shape);
  const phone = new Footprint(PHONE);
  // The director's own spawn point and lead, reached into for the count.
  const d = sim.director as unknown as {
    edgePoint(shift?: number): { x: number; z: number };
    leadX: number;
    leadZ: number;
    pullIn(p: { x: number; z: number }): void;
  };
  const out: Night = { print: 0, kills: 0, time: 0, edgeRises: 0, inPhoneView: 0, fenced: 0 };
  const edgePoint = d.edgePoint.bind(d);
  const pullIn = d.pullIn.bind(d);
  let pulled = false;
  d.pullIn = (p) => {
    pulled = true;
    pullIn(p);
  };
  d.edgePoint = (shift = 0) => {
    pulled = false;
    const p = edgePoint(shift);
    if (shift === 0) {
      out.edgeRises++;
      const h = sim.w.hero;
      const dist = sim.w.bossId !== 0 ? VIEW.distBoss : VIEW.dist;
      if (phone.onScreen(p.x - h.x - d.leadX, p.z - h.z - d.leadZ, dist)) {
        out.inPhoneView++;
        if (pulled) out.fenced++;
      }
    }
    return p;
  };
  const input: RunInput = { moveX: 0, moveZ: 0 };
  let print = 0;
  while (sim.w.time < seconds) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      const c = botChoice(sim.run);
      if (!c) break;
      sim.run.choose(c);
      continue;
    }
    sim.run.step(botInput(sim.run, input), DT);
    const v = sim.w.en.view;
    for (let i = 0; i < v.count; i++)
      print = (print * 31 + Math.round(v.x[i]! * 1000) * 7 + Math.round(v.z[i]! * 1000)) | 0;
    print = (print * 31 + Math.round(sim.w.hero.x * 1000)) | 0;
  }
  out.print = print;
  out.kills = sim.w.kills;
  out.time = sim.w.time;
  return out;
}

describe('the window shape', () => {
  it('the reference footprint is the one built for the default shape, edge for edge', () => {
    const built = new Footprint({ aspect: 16 / 9, pull: 1 });
    for (let k = 0; k < 360; k++) {
      const a = (k / 360) * Math.PI * 2;
      expect(built.edgeDistance(a)).toBe(REFERENCE_FOOTPRINT.edgeDistance(a));
    }
    expect(REFERENCE_FOOTPRINT.is(DEFAULT_VIEW_SHAPE)).toBe(true);
  });

  it('an upright phone sees further up and down the screen and less to the sides', () => {
    const phone = new Footprint(PHONE);
    // Screen-up on the ground is world (+x, -z); screen-right is (+x, +z).
    const up = Math.atan2(1, -1);
    const right = Math.atan2(1, 1);
    expect(phone.edgeDistance(up)).toBeGreaterThan(2 * REFERENCE_FOOTPRINT.edgeDistance(up));
    expect(phone.edgeDistance(right)).toBeCloseTo(8.5, 0);
    expect(REFERENCE_FOOTPRINT.edgeDistance(right)).toBeGreaterThan(14);
  });

  it('never told, or told the 16:9 shape, the night is the same step for step', () => {
    const plain = night(13, 150, null);
    expect(night(13, 150, DEFAULT_VIEW_SHAPE)).toEqual(plain);
    expect(night(13, 150, { aspect: 16 / 9, pull: 1 })).toEqual(plain);
    // A shape that makes no sense is the default too.
    expect(night(13, 150, { aspect: Number.NaN, pull: 0 })).toEqual(plain);
    expect(night(13, 150, { aspect: 1366 / 768, pull: 1 })).toEqual(plain);
  }, 120_000);

  it('the same shape gives the same night', () => {
    expect(night(7, 90, PHONE)).toEqual(night(7, 90, PHONE));
  }, 120_000);

  it('on an upright phone the dead rise out of sight, where on a 16:9 footprint they rose in it', () => {
    for (const seed of [13, 21]) {
      const before = night(seed, 300, null);
      const after = night(seed, 300, PHONE);
      // Told nothing, the director's "just past the edge" is inside the phone's screen: over a
      // third of the time on these seeds (921 of 2496 and 962 of 2454 in the first five minutes).
      expect(before.inPhoneView / before.edgeRises).toBeGreaterThan(0.3);
      // Told the phone, never, but where the fence leaves no ground out of sight.
      expect(after.edgeRises).toBeGreaterThan(200);
      expect(after.inPhoneView - after.fenced).toBe(0);
    }
  }, 300_000);
});
