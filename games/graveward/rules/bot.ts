/**
 * C14: the headless bot. Owned by the rules-core lane. Used by sim tests, the `?bot=1` dev route
 * and the e2e full night. M0 stub: walks a slow circle and takes the first option of every choice.
 */
import type { Choice, Run, RunInput } from './types';

export function botInput(run: Run, out: RunInput): RunInput {
  const h = run.view.hero;
  const a = Math.atan2(h.z, h.x) + Math.PI / 2;
  out.moveX = Math.cos(a) * 0.6 - h.x * 0.02;
  out.moveZ = Math.sin(a) * 0.6 - h.z * 0.02;
  return out;
}

export function botChoice(run: Run): Choice | null {
  const p = run.pending;
  if (!p) return null;
  switch (p.kind) {
    case 'level-up':
      return p.cards[0] ? { kind: 'card', cardId: p.cards[0].id } : { kind: 'reroll' };
    case 'reliquary':
      return p.items[0] ? { kind: 'gear', gearId: p.items[0] } : { kind: 'salvage' };
    case 'rite':
      return { kind: 'rite', rite: p.rites[0]! };
    case 'dawn':
      return { kind: 'leave' };
    case 'ended':
      return null;
  }
}
