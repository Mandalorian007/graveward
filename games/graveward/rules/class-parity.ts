/**
 * Test support for the class-parity tests: how many of thirty-two seeded nights reach dawn for a
 * class and a driver. Not used by the game.
 */
import { botChoice } from './bot';
import { NIGHT } from './director';
import { createSim } from './run';
import type { ClassId, Run, RunInput } from './types';

const DT = 1 / 60;
export const PARITY_SEEDS: readonly number[] = Array.from({ length: 32 }, (_, i) => i + 1);

/** Whether the night reached dawn. */
export function dawn(
  seed: number,
  classId: ClassId,
  drive: (r: Run, o: RunInput) => RunInput,
): boolean {
  const sim = createSim({ seed, classId });
  const input: RunInput = { moveX: 0, moveZ: 0 };
  while (sim.w.time < NIGHT.dawn + 1) {
    const p = sim.run.pending;
    if (p?.kind === 'ended') break;
    if (p) {
      const c = botChoice(sim.run);
      if (!c) break;
      sim.run.choose(c);
      continue;
    }
    sim.run.step(drive(sim.run, input), DT);
  }
  return sim.w.time >= NIGHT.dawn - 1;
}

/** Nights of the thirty-two that reached dawn. */
export function dawns(classId: ClassId, drive: (r: Run, o: RunInput) => RunInput): number {
  return PARITY_SEEDS.filter((s) => dawn(s, classId, drive)).length;
}
