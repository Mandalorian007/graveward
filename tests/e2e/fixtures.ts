/**
 * The e2e `test`: Playwright's, plus automatic guards. A test fails when any page in its context
 * logs a console error, throws an uncaught error, logs a `[layout]` warning, or ends with a
 * layout overflow (a widget larger than its region, asked through `window.__gwOverflows`,
 * present in every build). Specs import `test` and `expect` from this file.
 *
 * And the live Stormwatch hub is never spoken to (docs/stormwatch.md): while the committed
 * `STORMWATCH_HUB_URL` is set, every request to its origin, from any page of any spec, is
 * answered here the way the hub answers, and recorded (the `liveHub` fixture). No request to it
 * reaches the network.
 */
import { test as base, type Page, type Route } from '@playwright/test';
import { STORMWATCH_HUB_URL } from '../../games/graveward/stormwatch/config';

export * from '@playwright/test';

/** Console errors a spec expects (substring match); set with `allowErrors`. */
const allowed = new WeakMap<Page, string[]>();

/** Let this page log errors containing any of `substrings` without failing the test. */
export function allowErrors(page: Page, ...substrings: string[]): void {
  allowed.set(page, [...(allowed.get(page) ?? []), ...substrings]);
}

/** One event as the game sends it to the hub. */
export interface HubEvent {
  event_id: string;
  game_id: string;
  player_id: string;
  type: string;
  payload: Record<string, unknown>;
}

/** The stand-in for the live hub, for one test's browser context. */
export interface LiveHub {
  /** The committed hub's origin, or null while Stormwatch is switched off. */
  readonly origin: string | null;
  /** Every request to that origin: `METHOD path` (preflights included, if any reach the route). */
  readonly heard: string[];
  /** Events accepted, in order (an event sent twice is counted once, as the hub does). */
  readonly events: HubEvent[];
}

/** The Discord name the stand-in hub links every sign-in to. */
export const LINKED_NAME = 'Lantern';

const b64url = (s: string) =>
  Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const HUB_ORIGIN = STORMWATCH_HUB_URL ? new URL(STORMWATCH_HUB_URL).origin : null;

export const test = base.extend<{ guards: undefined; liveHub: LiveHub }>({
  liveHub: [
    async ({ context }, use) => {
      const hub: LiveHub = { origin: HUB_ORIGIN, heard: [], events: [] };
      if (HUB_ORIGIN) {
        const seen = new Set<string>();
        await context.route(
          (url) => url.origin === HUB_ORIGIN,
          async (route: Route) => {
            const req = route.request();
            const path = new URL(req.url()).pathname;
            hub.heard.push(`${req.method()} ${path}`);
            const headers = {
              'access-control-allow-origin': (await req.headerValue('origin')) ?? '*',
              'access-control-allow-headers': 'content-type, x-player-key, authorization',
              'access-control-allow-methods': 'GET, POST, OPTIONS',
              'cache-control': 'no-store',
            };
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
            if (req.method() === 'POST' && path === '/v1/events') {
              const batch = (req.postDataJSON() as { events: HubEvent[] }).events;
              const results = batch.map((e) => {
                const duplicate = seen.has(e.event_id);
                if (!duplicate) {
                  seen.add(e.event_id);
                  hub.events.push(e);
                }
                return { event_id: e.event_id, status: duplicate ? 'duplicate' : 'accepted' };
              });
              return route.fulfill({ status: 200, headers, json: { results, grants: [] } });
            }
            // Link Discord: the sign-in form comes here and goes straight back to the game with a
            // session for the player that started it, as the hub does once Discord says yes.
            if (req.method() === 'POST' && path === '/v1/link/discord/start') {
              const form = new URLSearchParams(req.postData() ?? '');
              const pid = form.get('player_id') ?? '';
              const claims = { acc: 'acc-e2e', pid, gid: form.get('game_id') };
              const token = `${b64url(JSON.stringify(claims))}.sig`;
              const back = `${form.get('return_to') ?? '/'}#sw_session=${token}`;
              return route.fulfill({ status: 303, headers: { location: back } });
            }
            if (req.method() === 'GET' && path === '/v1/me') {
              const account = { id: 'acc-e2e', name: LINKED_NAME, avatar: null };
              return route.fulfill({
                status: 200,
                headers,
                json: { account, member: true, wardrobe: [] },
              });
            }
            if (req.method() === 'POST' && path === '/v1/unlink') {
              return route.fulfill({ status: 200, headers, json: { ok: true } });
            }
            return route.fulfill({ status: 404, headers, json: { error: 'not_found' } });
          },
        );
      }
      await use(hub);
    },
    { auto: true },
  ],
  guards: [
    async ({ context }, use) => {
      const problems: string[] = [];
      const watch = (page: Page) => {
        const ok = (text: string) => (allowed.get(page) ?? []).some((s) => text.includes(s));
        page.on('console', (msg) => {
          const text = msg.text();
          if (msg.type() === 'error' && !ok(text)) problems.push(`console error: ${text}`);
          if (msg.type() === 'warning' && text.startsWith('[layout]')) problems.push(text);
        });
        page.on('pageerror', (err) => {
          if (!ok(err.message)) problems.push(`page error: ${err.message}`);
        });
      };
      for (const page of context.pages()) watch(page);
      context.on('page', watch);

      await use(undefined);

      for (const page of context.pages()) {
        if (page.isClosed()) continue;
        const overflows = await page
          .evaluate(() => {
            const fn = (window as unknown as { __gwOverflows?: () => unknown }).__gwOverflows;
            return fn ? fn() : [];
          })
          .catch(() => []);
        if (Array.isArray(overflows) && overflows.length > 0) {
          problems.push(`layout overflow: ${JSON.stringify(overflows)}`);
        }
      }
      if (problems.length > 0) throw new Error(`Page problems:\n  ${problems.join('\n  ')}`);
    },
    { auto: true },
  ],
});
