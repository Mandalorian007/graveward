import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
import { botChoice, botInput } from './bot';
import { createSim } from './run';
import type { RunInput } from './types';

it('seeds', () => {
  for (const core of ['fence-line', 'censer', 'restless-hound']) {
    for (let seed = 1; seed <= 30; seed++) {
      const sim = createSim({ seed, classId: 'warden' });
      const run = sim.run;
      const input: RunInput = { moveX: 0, moveZ: 0 };
      const at: string[] = [];
      let rank = 0;
      for (let s = 0; s < 60 * 60 * 11; ) {
        const p = run.pending;
        if (p) {
          if (p.kind === 'ended') break;
          if (p.kind === 'level-up') {
            const mine = p.cards.find((c) => c.skill === core);
            if (mine) run.choose({ kind: 'card', cardId: mine.id });
            else run.choose(botChoice(run)!);
          } else run.choose(botChoice(run)!);
          const r = sim.w.build.skills.find((x) => x.id === core)?.rank ?? 0;
          if (r !== rank) {
            rank = r;
            at.push(`r${r}@${Math.round(sim.w.time)}s/${sim.w.en.view.count}dead`);
          }
          continue;
        }
        run.step(botInput(run, input), 1 / 60);
        s++;
      }
      if (rank >= 6)
        appendFileSync('/private/tmp/claude-501/s/258473770310/scratchpad/seeds.out', `${core} seed ${seed} end ${Math.round(sim.w.time)} ${at.join(' ')}\n`);
    }
  }
}, 3_600_000);
