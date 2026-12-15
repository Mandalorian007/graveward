/**
 * Shards mend a badly hurt hero (D-018), and the `shard` event says how much (additive, w10), so
 * the life orb, the mark at the hero and the sound can show why life rose.
 */
import { describe, expect, it } from 'vitest';
import { createSim, XP } from './run';
import type { RunEvent } from './types';

const DT = 1 / 60;

/** Takes one shard worth `xp` at the hero's feet with life at `life01`; the shard events. */
function take(life01: number, xp = 10) {
  const sim = createSim({ seed: 1, classId: 'warden' });
  // The night opens on the rite: take the first one offered.
  while (sim.run.pending?.kind === 'rite')
    sim.run.choose({ kind: 'rite', rite: sim.run.pending.rites[0]! });
  const h = sim.w.hero;
  h.hp = h.hpMax * life01;
  sim.w.shards.add(h.x, h.z, xp);
  const out: RunEvent[] = [];
  const got: { xp: number; mend: number }[] = [];
  let gained = 0;
  for (let k = 0; k < 30 && got.length === 0; k++) {
    const before = h.hp;
    sim.run.step({ moveX: 0, moveZ: 0 }, DT);
    const n = sim.run.drainEvents(out);
    for (let i = 0; i < n; i++) {
      const e = out[i]!;
      if (e.type === 'shard') {
        got.push({ xp: e.xp, mend: e.mend ?? 0 });
        gained = h.hp - before;
      }
    }
  }
  return { got, gained, hpMax: h.hpMax };
}

describe('a shard that mends', () => {
  it('says how much life it gave back, on the curve, when the hero is badly hurt', () => {
    const t = take(0.5);
    expect(t.got).toHaveLength(1);
    const want = 10 * XP.mend * 0.5 ** XP.mendCurve;
    expect(t.got[0]!.mend).toBeCloseTo(want, 5);
    // The life rose by at least that much in the step it was taken.
    expect(t.gained).toBeGreaterThanOrEqual(t.got[0]!.mend - 1e-6);
  });

  it('says nothing was mended at full life', () => {
    const t = take(1);
    expect(t.got).toHaveLength(1);
    expect(t.got[0]!.mend).toBe(0);
  });

  it('never reports more than the life that was missing', () => {
    const t = take(0.999, 1000);
    expect(t.got[0]!.mend).toBeLessThanOrEqual(t.hpMax * 0.001 + 1e-6);
  });
});
