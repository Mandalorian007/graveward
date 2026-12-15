/**
 * The seam between the game and Stormwatch. The game talks to this interface only; ./index.ts
 * picks what stands behind it: the no-op client while `STORMWATCH_HUB_URL` is null, the real one
 * (./real.ts, on the engine's Stormwatch and events entries) when a hub is set.
 *
 * Stormwatch is never the game's problem: nothing here throws into the game, and a hub that is
 * down or slow costs the player nothing but a late report.
 */
import type { NightEvents, NightEventType } from './payload';

/** Where the night reporter sends its facts. */
export interface EventSink {
  emit<K extends NightEventType>(type: K, payload: NightEvents[K]): void;
}

export interface StormwatchClient extends EventSink {
  /** False when no hub is set. */
  readonly enabled: boolean;
  /** The random id this device plays under, or null when off. Never a name. */
  readonly playerId: string | null;
  /** Titles of what the hub granted for events just sent. Returns the undo. */
  onGrants(cb: (titles: readonly string[]) => void): () => void;
}
