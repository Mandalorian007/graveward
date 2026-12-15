/**
 * The real Stormwatch client: the engine's hub client (identity and the `POST /v1/events`
 * transport) and its durable events outbox, adapted to the game's seam (./client.ts).
 * ./index.ts builds it only when a hub is set; with no hub nothing in this file runs.
 *
 * The outbox keeps every event in the host's storage until the hub has answered for it, so a
 * night ended offline, or while the hub is down, is sent on a later visit. Each event's id is
 * made once, when it is queued, and kept through every retry: the hub dedupes by it.
 *
 * Link Discord (./ui.ts) goes through the same engine client: the hub's sign-in redirect, the
 * session it hands back in the URL, `me()` for the Discord name, and `unlink()`. Events go under
 * the device's random id either way; the hub ties that id to the Discord account once linked.
 */
import { createEvents, type Events } from '@thunderclap-engine/engine/events';
import type { Host } from '@thunderclap-engine/engine/host';
import type { StorageLike } from '@thunderclap-engine/engine/save';
import {
  createStormwatch,
  type FetchLike,
  type Grant,
  type StormwatchPage,
} from '@thunderclap-engine/engine/stormwatch';
import type { LinkResult, StormwatchClient } from './client';
import { STORMWATCH_GAME_ID } from './config';
import type { NightEvents } from './payload';

export interface RealClientOptions {
  readonly hubUrl: string;
  /** Tests and local play only: lets `hubUrl` be `http://` to this machine. */
  readonly allowLoopbackHttp?: boolean;
  readonly host: Pick<Host, 'storage'>;
  /** Tests pass these; the game takes the defaults (page fetch, host storage, window). */
  readonly fetch?: FetchLike;
  readonly storage?: StorageLike | null;
  readonly clock?: () => number;
  readonly win?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
  readonly liveDelayMs?: number;
  readonly backoffBaseMs?: number;
  /** The page the sign-in leaves from and comes back to (tests). Default `window`. */
  readonly page?: StormwatchPage;
}

/** Where the linked Discord name is kept between visits (the hub says it once per boot). */
export const NAME_KEY = 'thunderclap:graveward:sw-name';

export interface RealClient extends StormwatchClient {
  /** The outbox (tests read `pending` and call `flush`). */
  readonly events: Events<NightEvents>;
}

export function createRealClient(opts: RealClientOptions): RealClient {
  const storage = opts.storage !== undefined ? opts.storage : opts.host.storage.open();
  const sw = createStormwatch({
    hubUrl: opts.hubUrl,
    gameId: STORMWATCH_GAME_ID,
    storage,
    host: opts.host,
    ...(opts.allowLoopbackHttp ? { allowLoopbackHttp: true } : {}),
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.page ? { page: opts.page } : {}),
  });

  const listeners = new Set<(titles: readonly string[]) => void>();
  const events = createEvents<NightEvents, Grant>({
    gameId: STORMWATCH_GAME_ID,
    identity: sw.identity,
    transport: sw.transport,
    storage,
    ...(opts.win !== undefined ? { win: opts.win } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.liveDelayMs !== undefined ? { liveDelayMs: opts.liveDelayMs } : {}),
    ...(opts.backoffBaseMs !== undefined ? { backoffBaseMs: opts.backoffBaseMs } : {}),
    onGrants: (grants) => {
      if (grants.length === 0) return;
      const titles = grants.map((g) => g.title).filter((t) => typeof t === 'string' && t !== '');
      for (const fn of [...listeners]) {
        try {
          fn(titles);
        } catch {
          // A listener's bug must not stop the others or the sender.
        }
      }
    },
    // A failed send is retried by the outbox and never shown to the player.
    onError: () => {},
  });

  const read = (): string | null => {
    try {
      return storage?.getItem(NAME_KEY) ?? null;
    } catch {
      return null;
    }
  };
  const write = (value: string | null) => {
    try {
      if (value === null) storage?.removeItem(NAME_KEY);
      else storage?.setItem(NAME_KEY, value);
    } catch {
      // Storage blocked: the title says "Discord linked" without the name. Harmless.
    }
  };
  let name = read();
  /** `me()`, quietly: the name when the hub answers, and nothing thrown into the game. */
  const fetchName = async () => {
    try {
      const me = await sw.me();
      if (me) {
        name = me.account.name;
        write(name);
      }
    } catch {
      // Unreachable: keep the name we had.
    }
  };
  const complete = async (): Promise<LinkResult> => {
    let r: ReturnType<typeof sw.completeSignIn>;
    try {
      r = sw.completeSignIn();
    } catch {
      r = { status: 'none' };
    }
    if (r.status === 'signed-in') {
      await fetchName();
      return { status: 'linked', name };
    }
    if (r.status === 'error') return { status: 'error', code: r.error };
    if (!sw.getSession()) return { status: 'none' };
    // Linked on an earlier visit: refresh the name, and notice a link the hub let go (a 401).
    await fetchName();
    if (sw.getSession()) return { status: 'none' };
    name = null;
    write(null);
    return { status: 'ended' };
  };
  let completing: Promise<LinkResult> | null = null;

  return {
    enabled: true,
    events,
    playerId: sw.identity.playerId,
    emit(type, payload) {
      try {
        events.emit(type, payload as never);
      } catch {
        // A fact that can't be queued is lost quietly; the game goes on.
      }
    },
    onGrants(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    signIn() {
      try {
        sw.startDiscordSignIn();
      } catch (e) {
        console.warn('[stormwatch] Discord sign-in could not start:', e);
      }
    },
    completeSignIn() {
      completing ??= complete();
      return completing;
    },
    linked() {
      return sw.getSession() ? { name } : null;
    },
    async unlink() {
      try {
        await sw.unlink();
      } catch (e) {
        // A 401 means the hub already let this device go, and the engine forgot the session.
        if (sw.getSession()) throw e;
      }
      name = null;
      write(null);
    },
  };
}
