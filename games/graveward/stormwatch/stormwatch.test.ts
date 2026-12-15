import { loadPlayerIdentity } from '@thunderclap-engine/engine/events';
import { MemoryStorage, type StorageLike } from '@thunderclap-engine/engine/save';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunResult } from '../rules/types';
import type { EventSink } from './client';
import { STORMWATCH_GAME_ID, STORMWATCH_HUB_URL } from './config';
import { devHub, installStormwatch, pickClient, stormwatchFor } from './index';
import { createNightReport } from './night';
import { noopClient } from './noop';
import { createRealClient, type RealClientOptions } from './real';

const HUB = 'https://hub.test';
const NOW = 1_800_000_000_000;

interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}
type Route = (call: Call) => Response;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A hub stand-in: records every call; a route that throws is a hub that cannot be reached. */
function fakeHub(route: Route) {
  const calls: Call[] = [];
  const hub = {
    calls,
    route,
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(String(input));
      const call: Call = {
        method: init?.method ?? 'GET',
        path: url.pathname,
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      calls.push(call);
      return hub.route(call);
    },
  };
  return hub;
}

type Sent = { event_id: string; type: string; player_id: string; game_id: string; payload: object };
const eventsOf = (call: Call) => (call.body as { events: Sent[] }).events;
const accept: Route = (call) =>
  call.path === '/v1/events'
    ? json(200, {
        results: eventsOf(call).map((e) => ({ event_id: e.event_id, status: 'accepted' })),
        grants: [],
      })
    : json(404, { error: 'not_found' });
const down: Route = () => {
  throw new TypeError('Failed to reach the hub');
};

const clients: { events: { dispose(): void } }[] = [];
function real(
  storage: StorageLike,
  hub: ReturnType<typeof fakeHub>,
  over: Partial<RealClientOptions> = {},
) {
  const client = createRealClient({
    hubUrl: HUB,
    host: { storage: { open: () => storage } } as RealClientOptions['host'],
    storage,
    fetch: hub.fetch,
    clock: () => NOW,
    win: null,
    liveDelayMs: 0,
    ...over,
  });
  clients.push(client);
  return client;
}

afterEach(() => {
  for (const c of clients.splice(0)) c.events.dispose();
  vi.unstubAllGlobals();
});

const result: RunResult = {
  won: false,
  time: 245.5,
  level: 12,
  kills: 640,
  build: { rites: ['mourning'] } as unknown as RunResult['build'],
  chainsSeen: [],
  chainsFired: 0,
  dawnAt: 600,
  death: { by: 'wraith', attack: 'touch', text: "A Wraith's touch" } as RunResult['death'],
  elitesSlain: 1,
  bossSlain: false,
};

describe('stormwatch switched on (the committed hub)', () => {
  it("is committed switched on, to exactly the makers' hub", () => {
    // A tripwire. Turning Stormwatch on, moving it or switching it off (null, the kill switch)
    // is a deliberate step with its own order: docs/stormwatch.md. Whoever changes the URL
    // changes this line in the same commit, on purpose.
    expect(STORMWATCH_HUB_URL).toBe('https://opulent-cat-636.convex.site');
    expect(STORMWATCH_GAME_ID).toBe('graveward');
  });

  it('installs a client for an https hub, and sends nothing until a night is told', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const storage = new MemoryStorage();
    const sw = installStormwatch({ storage: { open: () => storage } } as never, HUB);
    expect(sw).not.toBeNull();
    expect(sw?.client.enabled).toBe(true);
    expect(sw?.night({ classId: 'warden', mode: 'practice' })).toBeNull();
    clients.push(sw?.client as unknown as (typeof clients)[number]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('stormwatch switched off (the kill switch: the hub URL null)', () => {
  it('builds nothing: no storage opened, no request', () => {
    const open = vi.fn(() => new MemoryStorage());
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const client = pickClient(null, { storage: { open } } as never);
    expect(client).toBe(noopClient);
    expect(client.enabled).toBe(false);
    expect(client.playerId).toBeNull();
    client.emit('graveward.night_begun', { class: 'warden' });
    expect(open).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('installs nothing into the game: null, with the host untouched', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    // Any read of the host (its storage) would throw: off means it is never asked.
    const host = new Proxy(
      {},
      {
        get: (_t, key) => {
          throw new Error(`host.${String(key)} was read while Stormwatch is off`);
        },
      },
    ) as never;
    expect(installStormwatch(host, null)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('takes a dev hub override only for this machine', () => {
    expect(devHub('?sw_hub=http://127.0.0.1:4010')).toBe('http://127.0.0.1:4010');
    expect(devHub('?sw_hub=http://localhost:4010/')).toBe('http://localhost:4010/');
    expect(devHub('?sw_hub=https://hub.test')).toBeNull();
    expect(devHub('?sw_hub=http://127.0.0.1.evil.test')).toBeNull();
    expect(devHub('?sw_hub=http://127.0.0.1:1/x?y')).toBeNull();
    expect(devHub('')).toBeNull();
  });

  it('falls back to off when the hub URL is not https', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = new MemoryStorage();
    expect(pickClient('http://hub.test', { storage: { open: () => storage } } as never)).toBe(
      noopClient,
    );
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('the night report', () => {
  function sink() {
    const sent: { type: string; payload: object }[] = [];
    const s: EventSink = { emit: (type, payload) => void sent.push({ type, payload }) };
    return { sent, s };
  }

  it('tells a night once: begun at its first step, ended at its end, under one id', () => {
    const { sent, s } = sink();
    let now = 5_000;
    const ids = ['night-1', 'night-2'];
    const r = createNightReport({
      sink: s,
      classId: 'lamplighter',
      daily: false,
      now: () => now,
      newId: () => ids.shift() ?? 'x',
    });
    expect(r.id()).toBeNull();
    r.begun('mourning');
    r.begun('salt');
    expect(r.id()).toBe('night-1');
    now += 300_000;
    r.ended(result);
    r.ended({ ...result, won: true });
    expect(sent).toEqual([
      { type: 'graveward.night_begun', payload: { class: 'lamplighter', rite: 'mourning' } },
      {
        type: 'graveward.night_ended',
        payload: {
          won: false,
          duration_ms: 300_000,
          play_seconds: 245,
          class: 'lamplighter',
          rite: 'mourning',
          level: 12,
          slain: 640,
          elites: 1,
          boss_felled: false,
          tier: 0,
          death_by: "A Wraith's touch",
        },
      },
    ]);
    expect(r.id()).toBe('night-1');
  });

  it('sends nothing for a night given up before its first step', () => {
    const { sent, s } = sink();
    const r = createNightReport({
      sink: s,
      classId: 'warden',
      daily: false,
      now: () => 0,
      newId: () => 'n',
    });
    r.ended(result);
    r.begun('salt');
    expect(sent).toEqual([]);
  });

  it('marks the daily night, and the practice yard sends nothing', () => {
    const { sent, s } = sink();
    const sw = stormwatchFor({ ...noopClient, enabled: true, emit: s.emit }, () => 0);
    expect(sw.night({ classId: 'warden', mode: 'practice' })).toBeNull();
    const daily = sw.night({ classId: 'warden', mode: 'daily' });
    daily?.begun(undefined);
    daily?.ended({ ...result, won: true, death: undefined, time: 0 });
    const plain = sw.night({ classId: 'warden', mode: undefined });
    plain?.begun('salt');
    expect(sent.map((e) => e.type)).toEqual([
      'graveward.night_begun',
      'graveward.night_ended',
      'graveward.night_begun',
    ]);
    expect(sent[0]?.payload).toEqual({ class: 'warden', daily: true });
    expect(sent[1]?.payload).toMatchObject({ daily: true, won: true, rite: 'mourning' });
    expect(sent[2]?.payload).toEqual({ class: 'warden', rite: 'salt' });
  });
});

describe('stormwatch with a hub (tests only)', () => {
  it('sends a night under the device id and key, and nothing personal', async () => {
    const storage = new MemoryStorage();
    const hub = fakeHub(accept);
    const client = real(storage, hub);
    const id = loadPlayerIdentity({ storage });
    expect(client.playerId).toBe(id.playerId);
    const night = stormwatchFor(client, () => NOW).night({ classId: 'warden', mode: 'night' });
    night?.begun('salt');
    night?.ended(result);
    await client.events.flush();
    expect(hub.calls.length).toBeGreaterThan(0);
    for (const call of hub.calls) {
      expect(call.method).toBe('POST');
      expect(call.path).toBe('/v1/events');
      expect(call.headers['x-player-key']).toBe(id.playerKey);
    }
    const sent = hub.calls.flatMap(eventsOf);
    expect(sent.map((e) => e.type)).toEqual(['graveward.night_begun', 'graveward.night_ended']);
    for (const e of sent) {
      expect(e).toMatchObject({ game_id: 'graveward', player_id: id.playerId });
    }
    expect(sent[0]?.payload).toEqual({ class: 'warden', rite: 'salt' });
    expect(sent[1]?.payload).toMatchObject({
      won: false,
      slain: 640,
      death_by: "A Wraith's touch",
    });
    expect(new Set(sent.map((e) => e.event_id)).size).toBe(2);
    expect(client.events.pending).toBe(0);
  });

  it('keeps a night through a hub that is down and a reload, then sends it once', async () => {
    const storage = new MemoryStorage();
    const hub = fakeHub(down);
    const first = real(storage, hub);
    first.emit('graveward.night_begun', { class: 'warden' });
    await first.events.flush();
    expect(first.events.pending).toBe(1);
    const tried = eventsOf(hub.calls[0] as Call)[0]?.event_id;
    first.events.dispose();

    // A new page on the same storage: the outbox is still there, and the hub is back.
    hub.route = accept;
    const second = real(storage, hub);
    expect(second.events.pending).toBe(1);
    await second.events.flush();
    expect(second.events.pending).toBe(0);
    const delivered = eventsOf(hub.calls.at(-1) as Call);
    expect(delivered.map((e) => e.type)).toEqual(['graveward.night_begun']);
    // The same event, under the same id: the hub dedupes by it.
    expect(delivered[0]?.event_id).toBe(tried);
  });
});

describe('Link Discord through the real client (tests only)', () => {
  const b64url = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const tokenFor = (pid: string) =>
    `${b64url(JSON.stringify({ acc: 'acc-1', pid, gid: 'graveward' }))}.sig`;
  function page(hash = '') {
    const p = {
      location: {
        href: `https://game.test/${hash}`,
        hash,
        assign: vi.fn(),
      },
      history: { state: null, replaceState: vi.fn() },
    };
    return p;
  }
  const linkHub: Route = (call) =>
    call.path === '/v1/me'
      ? json(200, {
          account: { id: 'acc-1', name: 'Lantern', avatar: null },
          member: true,
          wardrobe: [],
        })
      : call.path === '/v1/unlink'
        ? json(200, { ok: true })
        : accept(call);

  it('is signed out with nothing in the URL, and asks the hub nothing', async () => {
    const hub = fakeHub(linkHub);
    const client = real(new MemoryStorage(), hub, { page: page() });
    expect(await client.completeSignIn()).toEqual({ status: 'none' });
    expect(client.linked()).toBeNull();
    expect(hub.calls).toEqual([]);
  });

  it('takes the session the hub sends back, learns the name, and unlinks', async () => {
    const storage = new MemoryStorage();
    const hub = fakeHub(linkHub);
    const p = page();
    const client = real(storage, hub, { page: p });
    p.location.hash = `#sw_session=${tokenFor(client.playerId as string)}`;
    expect(await client.completeSignIn()).toEqual({ status: 'linked', name: 'Lantern' });
    expect(client.linked()).toEqual({ name: 'Lantern' });
    // The token leaves the address bar.
    expect(p.history.replaceState).toHaveBeenCalled();
    expect(hub.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /v1/me']);

    await client.unlink();
    expect(client.linked()).toBeNull();
    expect(hub.calls.at(-1)?.path).toBe('/v1/unlink');
  });

  it('refuses a session made for another device', async () => {
    const hub = fakeHub(linkHub);
    const p = page(`#sw_session=${tokenFor('someone-else')}`);
    const client = real(new MemoryStorage(), hub, { page: p });
    expect(await client.completeSignIn()).toEqual({ status: 'error', code: 'wrong_player' });
    expect(client.linked()).toBeNull();
  });

  it('switched off, the client links nothing and asks nothing', async () => {
    expect(await noopClient.completeSignIn()).toEqual({ status: 'none' });
    expect(noopClient.linked()).toBeNull();
  });
});
