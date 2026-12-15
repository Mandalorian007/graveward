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

/** How a Discord sign-in finished, read on boot (`completeSignIn`). */
export type LinkResult =
  | { readonly status: 'linked'; readonly name: string | null }
  /** A link from an earlier visit that the hub no longer honours (unlinked elsewhere, expired). */
  | { readonly status: 'ended' }
  | { readonly status: 'error'; readonly code: string }
  | { readonly status: 'none' };

/** The Discord account this device is linked to. `name` is null until the hub has said it. */
export interface DiscordLink {
  readonly name: string | null;
}

export interface StormwatchClient extends EventSink {
  /** False when no hub is set. */
  readonly enabled: boolean;
  /** The random id this device plays under, or null when off. Never a name. */
  readonly playerId: string | null;
  /** Titles of what the hub granted for events just sent. Returns the undo. */
  onGrants(cb: (titles: readonly string[]) => void): () => void;
  /** Link Discord: leaves the page for the hub's Discord sign-in, which comes back here. */
  signIn(): void;
  /** On boot, once: finish a sign-in that just came back, or check an earlier link still holds. */
  completeSignIn(): Promise<LinkResult>;
  /** The link on this device, or null. */
  linked(): DiscordLink | null;
  /** Unlink on the hub, then forget it here. Rejects when the hub can't be reached. */
  unlink(): Promise<void>;
}
