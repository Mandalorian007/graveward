/**
 * C12: sound. Owned by the audio lane. M0 stub: silent. All sound is procedural WebAudio
 * through the engine's `ctx.audio` buses (music, sfx, ui).
 */
import type { GwCtx } from '../game/ctx';
import type { RunEvent } from '../rules/types';

export type MusicMood = 'title' | 'night' | 'elite' | 'boss' | 'dawn' | 'silent';

export interface Sound {
  onEvents(events: readonly RunEvent[], count: number): void;
  /** Night progress 0..1 (dusk to dawn) and hero life 0..1 for the music's tension. */
  setIntensity(night01: number, life01: number): void;
  setMood(mood: MusicMood): void;
  /** UI clicks: card hover, pick, reroll, open panel. */
  ui(kind: 'hover' | 'pick' | 'reroll' | 'banish' | 'open' | 'close'): void;
  dispose(): void;
}

export function createSound(_ctx: GwCtx): Sound {
  return { onEvents() {}, setIntensity() {}, setMood() {}, ui() {}, dispose() {} };
}
