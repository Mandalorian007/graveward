/**
 * What a night tells the codex (`RunResult.codex`, `nightCodex`): the dead met and slain, the
 * cards, gear, rites and unions shown, and how often each chain fired.
 */
import { describe, expect, it } from 'vitest';
import { CHAIN_IDS } from '../content/skills';
import { botChoice, botInput } from './bot';
import { createRun, nightCodex, ritesFor } from './run';
import type { NightCodex, RunEvent, RunInput, RunResult } from './types';
import { ENEMY_KINDS } from './types';

const DT = 1 / 60;

interface Played {
  result: RunResult | null;
  live: NightCodex;
  kills: Record<string, number>;
  cards: Set<string>;
  gear: Set<string>;
  chains: Record<string, number>;
}

function play(seed: string, seconds: number, drain = true): Played {
  const run = createRun({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const ev: RunEvent[] = [];
  const out: Played = {
    result: null,
    live: nightCodex(run)!,
    kills: {},
    cards: new Set(),
    gear: new Set(),
    chains: {},
  };
  const read = () => {
    run.drainEvents(ev);
    for (const e of ev) {
      if (e.type === 'kill') out.kills[e.kind] = (out.kills[e.kind] ?? 0) + 1;
      if (e.type === 'chain') out.chains[e.chainId] = 1;
    }
  };
  for (let f = 0; f < seconds * 60; f++) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') {
        out.result = p.result;
        break;
      }
      if (p.kind === 'level-up') for (const c of p.cards) out.cards.add(c.id);
      if (p.kind === 'reliquary') for (const g of p.items) out.gear.add(g);
      const c = botChoice(run);
      if (!c) break;
      run.choose(c);
      continue;
    }
    run.step(botInput(run, input), DT);
    if (drain || f % 7 === 0) read();
  }
  // What the last steps left undrained (a slow reader still reads it all in the end).
  read();
  out.live = nightCodex(run)!;
  return out;
}

describe('what a night tells the codex', () => {
  it('starts empty but for the rites the night offers', () => {
    const run = createRun({ seed: 'codex-0', classId: 'warden' });
    const c = nightCodex(run)!;
    expect(c.met).toEqual([]);
    expect(c.slain).toEqual({});
    expect(c.cards).toEqual([]);
    expect(c.gear).toEqual([]);
    expect(c.unions).toEqual([]);
    expect(c.chains).toEqual({});
    expect(c.rites).toEqual(ritesFor('codex-0'));
  });

  it('offers the same rites when one was sworn at dusk', () => {
    const rites = ritesFor('codex-dusk');
    const run = createRun({ seed: 'codex-dusk', classId: 'warden', rite: rites[1]! });
    expect(nightCodex(run)!.rites).toEqual(rites);
  });

  it('counts the slain by kind, the same as the kill events', () => {
    for (const drain of [true, false]) {
      const p = play('codex-kills', 150, drain);
      const c = p.live;
      expect(Object.keys(p.kills).length).toBeGreaterThan(0);
      expect(c.slain).toEqual(p.kills);
      for (const kind of Object.keys(c.slain)) expect(c.met).toContain(kind);
    }
  });

  it('meets the dead that stand near you, each kind once, in order', () => {
    const c = play('codex-met', 120).live;
    expect(c.met[0]).toBe('shambler');
    expect(new Set(c.met).size).toBe(c.met.length);
    for (const kind of c.met) expect(ENEMY_KINDS).toContain(kind);
  });

  it('remembers every card dealt and every chain fired', () => {
    const p = play('codex-cards', 240);
    const c = p.live;
    expect(p.cards.size).toBeGreaterThan(3);
    expect(new Set(c.cards)).toEqual(p.cards);
    expect(new Set(c.gear)).toEqual(p.gear);
    expect(Object.keys(c.chains).sort()).toEqual(Object.keys(p.chains).sort());
    for (const [id, n] of Object.entries(c.chains)) {
      expect(CHAIN_IDS).toContain(id);
      expect(n).toBeGreaterThan(0);
    }
  });

  it('is in the result of a finished night, and is the same for the same seed', () => {
    const a = play('codex-end', 60 * 14);
    const b = play('codex-end', 60 * 14);
    expect(a.result).not.toBeNull();
    const c = a.result!.codex!;
    expect(c).toEqual(b.result!.codex);
    let slain = 0;
    for (const n of Object.values(c.slain)) slain += n ?? 0;
    expect(slain).toBe(a.result!.kills);
    let fired = 0;
    for (const n of Object.values(c.chains)) fired += n;
    expect(fired).toBe(a.result!.chainsFired);
    if (a.result!.death) expect(c.met).toContain(a.result!.death.by);
  }, 120_000); // Two whole nights: allow for a busy machine.

  it('has no codex for the practice yard to break', () => {
    const run = createRun({ seed: 'codex-yard', classId: 'warden', practice: {} });
    expect(nightCodex(run)!.rites).toEqual([]);
  });
});
