import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
import { botInput, scoreCard } from './bot';
import { DEALT_SKILLS } from '../content/skills';
import { createSim } from './run';
import type { Card, RunEvent, RunInput, SkillId } from './types';

const DT = 1 / 60;
const CAP = 60 * 60 * 14;
const SEEDS = Number(process.env.BAL_SEEDS ?? 10);
const CORES = (process.env.BAL_CORES ?? 'none').split(',');

function night(seed: string, core: string) {
  const sim = createSim({ seed, classId: 'warden' });
  const run = sim.run;
  if (core !== 'none' && !sim.w.build.skills.some((x) => x.id === core)) {
    sim.w.build.skills.push({ id: core as SkillId, rank: 1, oath: null, endless: 0 });
    sim.rebuild();
  }
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const ev: RunEvent[] = [];
  let dmgCore = 0;
  let dmgAll = 0;
  let got = -1;
  let won = false;
  let kills = 0;
  let level = 0;
  let k300 = 0;
  let death = '';
  for (let s = 0; s < CAP; ) {
    const p = run.pending;
    if (p) {
      if (p.kind === 'ended') {
        won = p.result.won;
        kills = p.result.kills;
        level = p.result.level;
        death = p.result.death?.text ?? '';
        break;
      }
      if (p.kind === 'level-up') {
        let best: Card | null = null;
        let bs = -1e9;
        for (const c of p.cards) {
          const sc = scoreCard(run, c) + (c.skill === core ? 20 : 0);
          if (sc > bs) {
            bs = sc;
            best = c;
          }
        }
        if (best) {
          if (best.skill === core && got < 0) got = sim.w.time;
          run.choose({ kind: 'card', cardId: best.id });
        } else run.choose({ kind: 'reroll' });
      } else if (p.kind === 'reliquary') {
        run.choose(p.union ? { kind: 'union' } : p.items[0] ? { kind: 'gear', gearId: p.items[0] } : { kind: 'salvage' });
      } else if (p.kind === 'rite') {
        run.choose({ kind: 'rite', rite: p.rites.includes('mourning') ? 'mourning' : p.rites[0]! });
      } else if (p.kind === 'dawn') run.choose({ kind: 'leave' });
      continue;
    }
    run.step(botInput(run, input), DT);
    s++;
    const n = run.drainEvents(ev);
    for (let i = 0; i < n; i++) {
      const e = ev[i]!;
      if (e.type === 'hit') {
        dmgAll += e.amount;
        if (e.skill === core) dmgCore += e.amount;
      } else if (e.type === 'kill' && sim.w.time < 300) k300++;
    }
  }
  const rank = (sim.w.build.skills as { id: SkillId; rank: number; oath?: boolean }[]).find((x) => x.id === core);
  if (process.env.BAL_VERBOSE) appendFileSync(process.env.BAL_OUT ?? '/dev/null', `  ${seed} ${won ? 'DAWN' : 'dead'} ${Math.round(sim.w.time)} ${death} | ${sim.w.build.skills.map((x) => `${x.id}:${x.rank}`).join(' ')}\n`);
  return { won, time: sim.w.time, kills, level, share: dmgAll ? dmgCore / dmgAll : 0, got, k300, rank: rank ? rank.rank : 0 };
}

it('balance', () => {
  if (process.env.BAL_OLD) (DEALT_SKILLS as SkillId[]).length = 9;
  for (const core of CORES) {
    let won = 0;
    let time = 0;
    let kills = 0;
    let level = 0;
    let share = 0;
    let k300 = 0;
    let rank = 0;
    let got = 0;
    for (let n = 1; n <= SEEDS; n++) {
      const r = night(`${process.env.BAL_PREFIX ?? "bal"}-${n}`, core);
      won += r.won ? 1 : 0;
      time += r.time;
      kills += r.kills;
      level += r.level;
      share += r.share;
      k300 += r.k300;
      rank += r.rank;
      got += r.got;
    }
    const f = (v: number) => (v / SEEDS).toFixed(1);
    appendFileSync(process.env.BAL_OUT ?? '/dev/null', `BAL ${process.env.BAL_OLD ? 'old ' : ''}${core.padEnd(16)} dawn ${won}/${SEEDS} time ${f(time)} kills ${f(kills)} k300 ${f(k300)} level ${f(level)} share ${(share / SEEDS * 100).toFixed(0)}% rank ${f(rank)} got@${f(got)}\n`);
  }
}, 3_600_000);
