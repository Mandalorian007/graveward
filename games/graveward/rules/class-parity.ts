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

/** Both classes over the same thirty-two seeds, and the nights only one of them saw dawn. */
export interface Parity {
  warden: number;
  lamp: number;
  /** Seeds where the Warden reached dawn and the Lamplighter did not. */
  wardenOnly: number;
  /** Seeds where the Lamplighter reached dawn and the Warden did not. */
  lampOnly: number;
  /** The most |wardenOnly - lampOnly| that chance alone gives (McNemar, about 95%), at least 2. */
  allowed: number;
}

export function parity(drive: (r: Run, o: RunInput) => RunInput): Parity {
  let warden = 0;
  let lamp = 0;
  let wardenOnly = 0;
  let lampOnly = 0;
  for (const s of PARITY_SEEDS) {
    const w = dawn(s, 'warden', drive);
    const l = dawn(s, 'lamplighter', drive);
    if (w) warden++;
    if (l) lamp++;
    if (w && !l) wardenOnly++;
    if (l && !w) lampOnly++;
  }
  const allowed = Math.max(2, Math.ceil(2 * Math.sqrt(wardenOnly + lampOnly)));
  return { warden, lamp, wardenOnly, lampOnly, allowed };
}
