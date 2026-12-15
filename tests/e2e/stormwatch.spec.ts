/**
 * Stormwatch (docs/stormwatch.md), both ways round.
 *
 * Switched off (the committed build, `STORMWATCH_HUB_URL` null): a whole night on the production
 * build, from the title to the end, makes no request beyond the game's own origin, shows no word
 * of Stormwatch and stores nothing of its own, even when asked for the dev hub override.
 *
 * Switched on (tests only): the dev server is pointed at a fake hub that this file starts on
 * 127.0.0.1 (`?sw_hub=`, dev builds and loopback addresses only). No real hub is ever spoken to.
 * The fake hub answers `POST /v1/events` the way the hub does: per-event results, deduped by id.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { armed, beginNight, boot, DEV_URL, gw, PREVIEW_URL, screen, shot, tap } from './helpers';

interface HubEvent {
  event_id: string;
  game_id: string;
  player_id: string;
  type: string;
  payload: Record<string, unknown>;
}

interface FakeHub {
  readonly url: string;
  /** Every request the hub heard: `METHOD path`. */
  readonly heard: string[];
  /** Events accepted, in order (an event sent twice is counted once, as the hub does). */
  readonly events: HubEvent[];
  close(): Promise<void>;
}

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((done) => {
    let text = '';
    req.on('data', (chunk) => {
      text += chunk;
    });
    req.on('end', () => done(text));
  });

async function startHub(): Promise<FakeHub> {
  let server: Server;
  const seen = new Set<string>();
  const hub: FakeHub = {
    url: '',
    heard: [],
    events: [],
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '').split('?')[0] ?? '';
    const cors = {
      'access-control-allow-origin': String(req.headers.origin ?? '*'),
      'access-control-allow-headers': 'content-type, x-player-key, authorization',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'cache-control': 'no-store',
    };
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { ...cors, 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    hub.heard.push(`${req.method} ${path}`);
    const body = await readBody(req);
    if (req.method === 'POST' && path === '/v1/events') {
      const batch = (JSON.parse(body) as { events: HubEvent[] }).events;
      const results = batch.map((e) => {
        const duplicate = seen.has(e.event_id);
        if (!duplicate) {
          seen.add(e.event_id);
          hub.events.push(e);
        }
        return { event_id: e.event_id, status: duplicate ? 'duplicate' : 'accepted' };
      });
      return json(200, { results, grants: [] });
    }
    return json(404, { error: 'not_found' });
  };
  server = createServer((req, res) => {
    handle(req, res).catch(() => {
      res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  (hub as { url: string }).url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return hub;
}

let hub: FakeHub;
test.beforeEach(async () => {
  hub = await startHub();
});
test.afterEach(async () => {
  await hub.close();
});

const STORMWATCH_KEY = /player|seq|events|stormwatch|sw-/;
const stored = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(localStorage));
const types = () => hub.events.map((e) => e.type);

/** Pause, then give up (the button asks once). */
async function giveUp(page: Page) {
  await tap(page, 'Escape');
  const pause = await armed(page, 'pause');
  const button = pause.locator('[data-action="give-up"]');
  await button.click();
  await button.click();
  await expect(screen(page, 'end')).toBeAttached();
}

test.describe('stormwatch switched off (the build players get)', () => {
  test('a whole night: no request off the game origin, no word of it, nothing stored', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const own = new URL(PREVIEW_URL).origin;
    const off: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (/^(?:data|blob|about):/.test(url)) return;
      if (new URL(url).origin !== own) off.push(`${req.method()} ${url}`);
    });
    // Even asked for the dev override, the production build knows no hub.
    await boot(page, `${PREVIEW_URL}?sw_hub=${encodeURIComponent(hub.url)}`);
    await armed(page, 'title');
    await beginNight(page, 'warden');
    await armed(page, 'rite');
    await tap(page, 'Digit1');
    // A few seconds of the night itself, past the moment a night would be reported begun.
    await page.waitForTimeout(2500);
    await giveUp(page);
    await armed(page, 'end');
    await shot(page, 'w6-storm/off-end');
    await page.waitForTimeout(500);

    expect(off).toEqual([]);
    expect(hub.heard).toEqual([]);
    expect((await stored(page)).filter((k) => STORMWATCH_KEY.test(k))).toEqual([]);
    await expect(page.locator('body')).not.toContainText(/Stormwatch|Discord/);
  });
});

test.describe('stormwatch against a fake hub on this machine (dev server)', () => {
  test('a night is told once: begun when it starts, ended when it is given up', async ({
    page,
  }) => {
    await boot(page, `${DEV_URL}?scene=night&seed=5&bot=1&sw_hub=${encodeURIComponent(hub.url)}`);
    await expect.poll(async () => (await gw(page)).time).toBeGreaterThan(0.5);
    await expect.poll(types).toEqual(['graveward.night_begun']);
    const begun = hub.events[0];
    expect(begun?.payload.class).toBe('warden');
    expect(Object.keys(begun?.payload ?? {}).every((k) => ['class', 'rite'].includes(k))).toBe(
      true,
    );

    await giveUp(page);
    await expect.poll(types).toEqual(['graveward.night_begun', 'graveward.night_ended']);
    const ended = hub.events[1]?.payload ?? {};
    expect(ended).toMatchObject({
      won: false,
      class: 'warden',
      boss_felled: false,
      tier: 0,
      elites: 0,
    });
    // Given up, not killed: no cause. Never a daily flag on an ordinary night.
    expect('death_by' in ended).toBe(false);
    expect('daily' in ended).toBe(false);
    for (const key of ['duration_ms', 'play_seconds', 'level', 'slain']) {
      const v = ended[key];
      expect(typeof v === 'number' && Number.isInteger(v) && v >= 0, key).toBe(true);
    }
    expect(Number(ended.duration_ms)).toBeGreaterThanOrEqual(Number(ended.play_seconds) * 1000);

    const playerId = hub.events[0]?.player_id;
    expect(playerId).toMatch(/^[0-9a-f-]{16,}$/i);
    for (const e of hub.events)
      expect(e).toMatchObject({ game_id: 'graveward', player_id: playerId });

    // The next night is a new one; the last is never told again.
    await armed(page, 'end');
    await tap(page, 'Enter');
    await expect(screen(page, 'night')).toBeAttached();
    await expect.poll(types).toHaveLength(3);
    expect(types()[2]).toBe('graveward.night_begun');
    await page.waitForTimeout(400);
    expect(types()).toHaveLength(3);
  });
});
