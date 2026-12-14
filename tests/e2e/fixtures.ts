/**
 * The e2e `test`: Playwright's, plus automatic guards. A test fails when any page in its context
 * logs a console error, throws an uncaught error, logs a `[layout]` warning, or ends with a
 * layout overflow (a widget larger than its region, asked through `window.__gwOverflows`,
 * present in every build). Specs import `test` and `expect` from this file.
 */
import { test as base, type Page } from '@playwright/test';

export * from '@playwright/test';

/** Console errors a spec expects (substring match); set with `allowErrors`. */
const allowed = new WeakMap<Page, string[]>();

/** Let this page log errors containing any of `substrings` without failing the test. */
export function allowErrors(page: Page, ...substrings: string[]): void {
  allowed.set(page, [...(allowed.get(page) ?? []), ...substrings]);
}

export const test = base.extend<{ guards: undefined }>({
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
