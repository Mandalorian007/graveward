/**
 * C11: the HUD and the choice panels. Owned by the hud lane. M0 stub: shows nothing and picks
 * the first option for every choice so the night can be played end to end.
 */
import type { Camera } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import type { Choice, Pending, RunEvent, RunHud } from '../rules/types';

export interface Hud {
  /** Called every rendered frame with the run's HUD model. Cache DOM writes. */
  update(hud: RunHud, camera: Camera): void;
  /** Damage numbers, the first-chain line, level-up banner, elite name plate. */
  onEvents(events: readonly RunEvent[], count: number, camera: Camera): void;
  show(): void;
  hide(): void;
  dispose(): void;
}

export function createHud(_ctx: GwCtx): Hud {
  return { update() {}, onEvents() {}, show() {}, hide() {}, dispose() {} };
}

/**
 * Opens the panel for a pending choice (level-up cards, reliquary, rite, dawn, end) and calls
 * `choose` with the player's pick. A reroll or banish calls `choose` and expects the panel to be
 * re-opened with the new `Pending`. Returns a closer.
 */
export function openChoice(
  _ctx: GwCtx,
  pending: Pending,
  choose: (choice: Choice) => void,
): () => void {
  queueMicrotask(() => {
    switch (pending.kind) {
      case 'level-up':
        if (pending.cards[0]) choose({ kind: 'card', cardId: pending.cards[0].id });
        break;
      case 'reliquary':
        choose(pending.items[0] ? { kind: 'gear', gearId: pending.items[0] } : { kind: 'salvage' });
        break;
      case 'rite':
        if (pending.rites[0]) choose({ kind: 'rite', rite: pending.rites[0] });
        break;
      case 'dawn':
        choose({ kind: 'leave' });
        break;
      case 'ended':
        break;
    }
  });
  return () => {};
}
