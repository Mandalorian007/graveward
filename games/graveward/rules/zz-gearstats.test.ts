// Temporary measuring harness (not committed).
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { GEAR, isGearId } from '../content/gear';
import { botChoice, botInput } from './bot';
import { createSim } from './run';
import type { RunInput } from './types';

function night(seed: number, gear: boolean) {
  const sim = createSim({ seed, classId: 'warden' });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  let offers = 0;
  let dead = 0;
  let match = 0;
  let minHp = 1;
  let hurtTotal = 0;
  const buf: import('./types').RunEvent[] = [];
  while (sim.w.time < 20 * 60) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      if (p.kind === 'reliquary' && !p.union) {
        offers++;
        const owned = new Set(sim.run.build.skills.map((s) => s.id));
        const good = p.items.filter((id) => {
          if (!isGearId(id)) return false;
          const g = GEAR[id];
          return g.touches.some((s) => owned.has(s));
        });
        const usable = p.items.filter((id) => {
          if (!isGearId(id)) return false;
          const g = GEAR[id];
          return g.requires.length === 0 || g.requires.some((s) => owned.has(s));
        });
        if (usable.length === 0) dead++;
        if (good.length > 0) match++;
      }
      const c = botChoice(sim.run);
      if (!c) throw new Error('no answer');
      const before = { ...sim.run.build.gear };
      const rr = sim.run.build.rerolls;
      sim.run.choose(c);
      if (!gear && c.kind === 'gear') {
        sim.run.build.gear = before;
        sim.run.build.rerolls = rr;
        sim.rebuild();
      }
      continue;
    }
    sim.run.step(botInput(sim.run, input), 1 / 60);
    sim.run.drainEvents(buf);
    for (const e of buf) if (e.type === 'hurt') hurtTotal += e.amount;
    minHp = Math.min(minHp, sim.w.hero.hp / sim.w.hero.hpMax);
  }
  const p = sim.run.pending;
  const r = p?.kind === 'ended' ? p.result : null;
  let chains = 0;
  for (const n of sim.w.chainCount) chains += n;
  return {
    seed,
    gear,
    won: r?.won ?? null,
    end: Math.round(sim.w.time),
    level: sim.run.hud().level,
    kills: sim.w.kills,
    chains,
    hurt: Math.round(hurtTotal),
    offers,
    dead,
    match,
    worn: Object.values(sim.run.build.gear).join(','),
  };
}

it('gear stats', () => {
  const rows = [];
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    for (const g of [false, true]) rows.push(night(seed, g));
  }
  writeFileSync(process.env.GEAR_OUT ?? '/dev/null', rows.map((r) => JSON.stringify(r)).join('\n'));
}, 1_200_000);
