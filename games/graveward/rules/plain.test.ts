/**
 * The plain player (rules/plain.ts) plays like a person on a keyboard: eight keys, each held a
 * while, turned late. Its balance numbers are in pace-plain.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { PLAIN, plainChooser, plainDriver } from './plain';
import { createSim } from './run';
import type { Card, Run, RunInput } from './types';

const DT = 1 / 60;

/** Sixty seconds of a seeded night, the keys the plain player pressed and when. */
function keys(seed: number, seconds = 60): { t: number; x: number; z: number }[] {
  const sim = createSim({ seed, classId: 'warden' });
  const drive = plainDriver(seed);
  const choose = plainChooser(seed);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const out: { t: number; x: number; z: number }[] = [];
  while (sim.w.time < seconds) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      sim.run.choose(choose(sim.run)!);
      continue;
    }
    drive(sim.run, input);
    out.push({ t: sim.w.time, x: input.moveX, z: input.moveZ });
    sim.run.step(input, DT);
  }
  return out;
}

describe('the plain player', () => {
  it('presses one of eight keys at a time, and never lets go', () => {
    for (const k of keys(3)) {
      expect(Math.hypot(k.x, k.z)).toBeCloseTo(1, 6);
      const a = Math.atan2(k.z, k.x) / (Math.PI / 4);
      expect(Math.abs(a - Math.round(a))).toBeLessThan(1e-6);
    }
  });

  it('holds a key a while: never two turns inside a glance and a reaction, a few a second at most', () => {
    for (const seed of [1, 2, 3]) {
      const ks = keys(seed);
      const turns: number[] = [];
      for (let i = 1; i < ks.length; i++) {
        if (ks[i]!.x !== ks[i - 1]!.x || ks[i]!.z !== ks[i - 1]!.z) turns.push(ks[i]!.t);
      }
      expect(turns.length).toBeGreaterThan(10);
      for (let i = 1; i < turns.length; i++) {
        expect(turns[i]! - turns[i - 1]!).toBeGreaterThanOrEqual(PLAIN.glance + PLAIN.react - DT);
      }
      // A person, not a twitch: well under one turn a second over the minute.
      expect(turns.length / 60).toBeLessThan(1);
    }
  });

  it('plays the same night the same way', () => {
    expect(keys(7, 30)).toEqual(keys(7, 30));
  });

  it('takes a union first, then a card lit gold, then any card', () => {
    const choose = plainChooser(1);
    const card = (id: string, lit: boolean): Card => ({
      id,
      kind: 'skill',
      chainsWith: lit ? ['coffin-nails'] : [],
    });
    const run = (pending: Run['pending']) => ({ pending, build: { rerolls: 0 } }) as Run;
    expect(
      choose(run({ kind: 'reliquary', items: ['restless-boots'], union: 'pallbearers' })),
    ).toEqual({
      kind: 'union',
    });
    for (let i = 0; i < 20; i++) {
      const c = choose(
        run({ kind: 'level-up', cards: [card('a', false), card('b', true), card('c', false)] }),
      );
      expect(c).toEqual({ kind: 'card', cardId: 'b' });
    }
    const picked = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const c = choose(run({ kind: 'level-up', cards: [card('a', false), card('c', false)] }));
      if (c?.kind === 'card') picked.add(c.cardId);
    }
    expect([...picked].sort()).toEqual(['a', 'c']);
  });
});
