/**
 * Stormwatch (docs/stormwatch.md), as committed and against a fake hub.
 *
 * As committed, on the production build (what players get):
 *   - switched on (`STORMWATCH_HUB_URL` set): a whole night tells the hub exactly once that it
 *     began and once that it ended, with the contract's fields, and nothing else leaves the
 *     game's origin; the practice yard tells the hub nothing. The live hub is never spoken to:
 *     the `liveHub` fixture (./fixtures.ts) answers for it and records what it was sent.
 *   - switched off (null, the kill switch): a whole night makes no request beyond the game's own
 *     origin, shows no word of Stormwatch and stores nothing of its own, even when asked for the
 *     dev hub override.
 *
 * Switched on (tests only): the dev server is pointed at a fake hub that this file starts on
 * 127.0.0.1 (`?sw_hub=`, dev builds and loopback addresses only). No real hub is ever spoken to.
 * The fake hub answers `POST /v1/events` the way the hub does: per-event results, deduped by id.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { STORMWATCH_HUB_URL } from '../../games/graveward/stormwatch/config';
import { expect, type HubEvent, LINKED_NAME, test } from './fixtures';
import {
  armed,
  beginNight,
  boot,
  button,
  DEV_URL,
  gw,
  PREVIEW_URL,
  screen,
  shot,
  tap,
} from './helpers';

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

/** Every request a page makes beyond the game's own origin: `METHOD url`. */
function offOrigin(page: Page): string[] {
  const own = new URL(PREVIEW_URL).origin;
  const off: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (/^(?:data|blob|about):/.test(url)) return;
    if (new URL(url).origin !== own) off.push(`${req.method()} ${url}`);
  });
  return off;
}

if (STORMWATCH_HUB_URL !== null) {
  test.describe('stormwatch switched on (the build players get)', () => {
    test('a whole night is told to the hub once each way, and nothing else leaves', async ({
      page,
      liveHub,
    }) => {
      test.setTimeout(60_000);
      const hubOrigin = 'https://opulent-cat-636.convex.site';
      expect(liveHub.origin).toBe(hubOrigin);
      const off = offOrigin(page);
      const hubTypes = () => liveHub.events.map((e) => e.type);

      // Asked for the dev override, the production build still knows only the committed hub.
      await boot(page, `${PREVIEW_URL}?sw_hub=${encodeURIComponent(hub.url)}`);
      await armed(page, 'title');
      await beginNight(page, 'warden');
      await armed(page, 'rite');
      await tap(page, 'Digit1');
      await expect.poll(hubTypes, { timeout: 15_000 }).toEqual(['graveward.night_begun']);
      const begun = liveHub.events[0];
      expect(begun?.payload.class).toBe('warden');
      expect(typeof begun?.payload.rite).toBe('string');
      expect(Object.keys(begun?.payload ?? {}).sort()).toEqual(['class', 'rite']);

      await giveUp(page);
      await armed(page, 'end');
      await shot(page, 'storm-on/end');
      await expect
        .poll(hubTypes, { timeout: 15_000 })
        .toEqual(['graveward.night_begun', 'graveward.night_ended']);
      const ended = liveHub.events[1]?.payload ?? {};
      expect(ended).toMatchObject({
        won: false,
        class: 'warden',
        rite: begun?.payload.rite,
        boss_felled: false,
        tier: 0,
        elites: 0,
      });
      expect(Object.keys(ended).sort()).toEqual(
        [
          'boss_felled',
          'class',
          'duration_ms',
          'elites',
          'level',
          'play_seconds',
          'rite',
          'slain',
          'tier',
          'won',
        ].sort(),
      );
      for (const key of ['duration_ms', 'play_seconds', 'level', 'slain']) {
        const v = ended[key];
        expect(typeof v === 'number' && Number.isInteger(v) && v >= 0, key).toBe(true);
      }
      expect(Number(ended.duration_ms)).toBeGreaterThanOrEqual(Number(ended.play_seconds) * 1000);

      const playerId = begun?.player_id;
      expect(playerId).toMatch(/^[0-9a-f-]{16,}$/i);
      for (const e of liveHub.events)
        expect(e).toMatchObject({ game_id: 'graveward', player_id: playerId });
      expect(new Set(liveHub.events.map((e) => e.event_id)).size).toBe(2);

      // Nothing more is told, and nothing but the hub's events address leaves the origin.
      await page.waitForTimeout(2000);
      expect(hubTypes()).toHaveLength(2);
      const events = `${hubOrigin}/v1/events`;
      expect(liveHub.heard).toContain('POST /v1/events');
      for (const h of liveHub.heard) expect(['POST /v1/events', 'OPTIONS /v1/events']).toContain(h);
      expect(off.length).toBeGreaterThan(0);
      for (const r of off) expect([`POST ${events}`, `OPTIONS ${events}`]).toContain(r);
      expect(hub.heard).toEqual([]);
      await expect(page.locator('body')).not.toContainText(/Stormwatch|Discord/);
    });

    test('the practice yard tells the hub nothing', async ({ page, liveHub }) => {
      test.setTimeout(60_000);
      const off = offOrigin(page);
      await boot(page);
      await armed(page, 'title');
      await button(page, 'Practice yard').click();
      await armed(page, 'yard');
      await button(page, 'Begin practice').click();
      await expect(screen(page, 'night')).toBeAttached();
      await page.waitForTimeout(2500);
      await giveUp(page);
      await armed(page, 'end');
      // Longer than the outbox's send delay: a yard night that was queued would arrive by now.
      await page.waitForTimeout(3000);

      expect(liveHub.heard).toEqual([]);
      expect(liveHub.events).toEqual([]);
      expect(off).toEqual([]);
    });
  });

  test.describe('Link Discord (the build players get)', () => {
    for (const size of [
      { width: 1366, height: 768 },
      { width: 390, height: 844 },
    ]) {
      test(`the title links Discord after asking, and Settings unlinks (${size.width})`, async ({
        page,
        liveHub,
      }) => {
        test.setTimeout(60_000);
        await page.setViewportSize(size);
        const off = offOrigin(page);
        await boot(page);
        const title = await armed(page, 'title');
        const link = title.locator('[data-action="link-discord"]');
        await expect(link).toBeVisible();
        await expect(link).toContainText('Link Discord');
        // Last in the menu, reached by the keyboard like the rest.
        await expect(title.locator('.gw-menu .gw-btn').last()).toHaveAttribute(
          'data-action',
          'link-discord',
        );
        await shot(page, `storm-on/title-signed-out-${size.width}`);

        // It asks first. Cancel changes nothing.
        await link.click();
        const confirm = await armed(page, 'discord-confirm');
        await expect(confirm).toContainText('come straight back');
        await expect(confirm.locator('[data-action="go-discord"]')).toBeFocused();
        await shot(page, `storm-on/confirm-${size.width}`);
        await confirm.locator('[data-action="cancel"]').click();
        await expect(page.locator('[data-panel="discord-confirm"]')).toHaveCount(0);
        expect(liveHub.heard).toEqual([]);

        // Then the sign-in: away to the hub (the stand-in) and straight back, linked.
        await link.click();
        await (await armed(page, 'discord-confirm')).locator('[data-action="go-discord"]').click();
        await page.waitForURL((u) => u.origin === new URL(PREVIEW_URL).origin);
        const back = await armed(page, 'title');
        const linked = back.locator('[data-action="discord"]');
        await expect(linked).toHaveText(`Linked as ${LINKED_NAME}`);
        await expect(back.locator('[data-action="link-discord"]')).toHaveCount(0);
        // The session left the address bar.
        expect(page.url()).not.toContain('sw_session');
        expect(liveHub.heard).toContain('POST /v1/link/discord/start');
        expect(liveHub.heard).toContain('GET /v1/me');
        await shot(page, `storm-on/title-linked-${size.width}`);

        // Linked on the title opens Settings, where Unlink is.
        await linked.click();
        const settings = await armed(page, 'settings');
        const section = settings.locator('[data-section="discord"]');
        await expect(section).toContainText(`Linked as ${LINKED_NAME}`);
        const unlink = section.locator('[data-action="unlink-discord"]');
        await expect(unlink).toHaveText('Unlink');
        await unlink.scrollIntoViewIfNeeded();
        await shot(page, `storm-on/settings-linked-${size.width}`);
        await unlink.click();
        await expect(section.locator('[data-action="link-discord"]')).toBeVisible();
        expect(liveHub.heard).toContain('POST /v1/unlink');

        // Only the hub was ever asked anything.
        const hubOrigin = 'https://opulent-cat-636.convex.site';
        for (const r of off) expect(r).toMatch(new RegExp(`^[A-Z]+ ${hubOrigin}/v1/`));
      });
    }
  });
} else {
  test.describe('stormwatch switched off (the kill switch)', () => {
    test('a whole night: no request off the game origin, no word of it, nothing stored', async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const off = offOrigin(page);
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
      // No Link Discord on the title or in Settings.
      await boot(page);
      const title = await armed(page, 'title');
      await expect(title.locator('[data-action="link-discord"]')).toHaveCount(0);
      await title.getByRole('button', { name: 'Settings' }).click();
      const settings = await armed(page, 'settings');
      await expect(settings.locator('[data-section="discord"]')).toHaveCount(0);
      await expect(page.locator('body')).not.toContainText(/Stormwatch|Discord/);
    });
  });
}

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
