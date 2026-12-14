/**
 * The game's sounds hold still while the pause menu is up. The engine's in-game pause is
 * `audio.pause()` / `audio.unpause()` (engine audio README, "Pause"): every bus but the kept ones
 * ramps to silence and its voices freeze in place, so the dead's groans and the skills' sounds
 * resume exactly where they stopped instead of running on under the menu. Music and the menu's
 * own clicks keep playing.
 *
 * The pause menu is the transparent scene named `pause` (scenes/pause.ts) on the scene stack; this
 * watches the stack, so a menu opened by any key, pad or touch button is covered, and so is a
 * flow change that clears the stack under the menu.
 */

import type { BusId } from '@thunderclap-engine/engine/audio';

/** The scene name the pause menu uses on the stack. */
export const PAUSE_SCENE = 'pause';

/** Buses that keep playing under the pause menu. */
export const PAUSE_KEEPS: readonly BusId[] = ['ui', 'music'];

/** The slice of the engine's `SceneStack` this reads. */
export interface PauseStack {
  readonly scenes: readonly { readonly name?: string }[];
  onTransition(fn: () => void): () => void;
}

/** The slice of the engine's `AudioEngine` this drives. */
export interface PauseAudio {
  readonly paused: boolean;
  pause(opts?: { keep?: readonly BusId[] }): void;
  unpause(): void;
}

/** Keep `audio` paused exactly while a pause scene is on `stack`. Returns the undo. */
export function installPauseAudio(stack: PauseStack, audio: PauseAudio): () => void {
  let held = false;
  const sync = (): void => {
    const want = stack.scenes.some((s) => s.name === PAUSE_SCENE);
    if (want === held) return;
    held = want;
    if (want) audio.pause({ keep: PAUSE_KEEPS });
    else if (audio.paused) audio.unpause();
  };
  const off = stack.onTransition(sync);
  sync();
  return () => {
    off();
    if (held && audio.paused) audio.unpause();
    held = false;
  };
}
