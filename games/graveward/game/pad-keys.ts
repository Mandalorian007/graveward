/**
 * Reroll and banish from a pad while a choice panel is open. The engine hands the pad to the
 * panel stack under a modal (A picks, the stick walks), and the game's input reads nothing, so
 * X and Y never reach the level-up panel's own keys (R and B). This reads the pad directly and
 * sends the panel the key it already knows, once per press.
 *
 * A shim: it goes when the panels read the pad themselves (see docs/workstreams/shell.md).
 */

/** Standard-mapping pad buttons and the key each stands for in a panel. */
export const PAD_PANEL_KEYS: readonly { button: number; code: string }[] = [
  { button: 2, code: 'KeyR' },
  { button: 3, code: 'KeyB' },
];

export interface PadLike {
  readonly buttons: readonly { readonly pressed: boolean }[];
}

/** Whether any button of any pad is down (the pad is what the player is holding). */
export function padPressed(pads: ArrayLike<PadLike | null>): boolean {
  for (let i = 0; i < pads.length; i++) {
    const buttons = pads[i]?.buttons;
    if (!buttons) continue;
    for (let b = 0; b < buttons.length; b++) if (buttons[b]?.pressed) return true;
  }
  return false;
}

/** Turns held buttons into one `send(code)` per fresh press. Allocates nothing per poll. */
export class PadKeys {
  private readonly was: boolean[] = PAD_PANEL_KEYS.map(() => false);

  constructor(private readonly send: (code: string) => void) {}

  /** `active` false (no panel open) still tracks what is held, so a held button never fires. */
  poll(pads: ArrayLike<PadLike | null>, active: boolean): void {
    for (let k = 0; k < PAD_PANEL_KEYS.length; k++) {
      const key = PAD_PANEL_KEYS[k];
      if (!key) continue;
      let down = false;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i]?.buttons[key.button]?.pressed) down = true;
      }
      if (down && !this.was[k] && active) this.send(key.code);
      this.was[k] = down;
    }
  }
}
