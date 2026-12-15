// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { titlePanel } from '../ui/menus';
import type { DiscordLink, LinkResult, StormwatchClient } from './client';
import { noopClient } from './noop';
import { type ConfirmView, createDiscordUi, DISCORD_COPY } from './ui';

function fakeClient(start: DiscordLink | null = null, result: LinkResult = { status: 'none' }) {
  let link = start;
  const client = {
    enabled: true,
    playerId: 'p-1',
    emit: vi.fn(),
    onGrants: () => () => {},
    signIn: vi.fn(),
    completeSignIn: vi.fn(async () => {
      if (result.status === 'linked') link = { name: result.name };
      return result;
    }),
    linked: () => link,
    unlink: vi.fn(async () => {
      link = null;
    }),
  } satisfies StormwatchClient;
  return client;
}

function setup(client: StormwatchClient) {
  const shown: ConfirmView[] = [];
  const closed = vi.fn();
  const toast = vi.fn();
  const flush = vi.fn();
  const ui = createDiscordUi({
    client,
    show: (view) => {
      shown.push(view);
      document.body.append(view.element);
      return () => {
        view.element.remove();
        closed();
      };
    },
    toast,
    flush,
  });
  return { ui, shown, closed, toast, flush };
}

const buttons = (root: HTMLElement) => [...root.querySelectorAll('button')];

describe('Link Discord while Stormwatch is off', () => {
  it('is not built, and the title has no entry and no word of Discord', () => {
    expect(
      createDiscordUi({ client: noopClient, show: vi.fn(), toast: vi.fn(), flush: vi.fn() }),
    ).toBeNull();
    const title = titlePanel({ onBegin: vi.fn(), onSettings: vi.fn(), discord: null });
    expect(title.element.textContent).not.toMatch(/Discord/);
    expect(title.element.querySelector('[data-action="link-discord"]')).toBeNull();
  });
});

describe('Link Discord on the title', () => {
  it('signed out: asks first, then signs in, keeping the save', () => {
    const client = fakeClient();
    const { ui, shown, flush } = setup(client);
    const entry = ui?.titleEntry(vi.fn()) as HTMLElement;
    const title = titlePanel({ onBegin: vi.fn(), onSettings: vi.fn(), discord: entry });
    document.body.append(title.element);
    const link = title.element.querySelector<HTMLButtonElement>('[data-action="link-discord"]');
    expect(link?.textContent).toContain(DISCORD_COPY.link);
    link?.click();
    // The confirm, not the sign-in.
    expect(client.signIn).not.toHaveBeenCalled();
    expect(shown).toHaveLength(1);
    const confirm = shown[0]?.element as HTMLElement;
    expect(confirm.textContent).toContain(DISCORD_COPY.confirmBody);
    expect(shown[0]?.focus.textContent).toBe(DISCORD_COPY.confirmGo);
    // Cancel changes nothing.
    confirm.querySelector<HTMLButtonElement>('[data-action="cancel"]')?.click();
    expect(client.signIn).not.toHaveBeenCalled();
    link?.click();
    shown[1]?.element.querySelector<HTMLButtonElement>('[data-action="go-discord"]')?.click();
    expect(flush).toHaveBeenCalled();
    expect(client.signIn).toHaveBeenCalledTimes(1);
    title.element.remove();
  });

  it('linked: says the name and opens Settings', () => {
    const openSettings = vi.fn();
    const { ui } = setup(fakeClient({ name: 'Lantern' }));
    const entry = ui?.titleEntry(openSettings) as HTMLElement;
    const [b] = buttons(entry);
    expect(b?.textContent).toBe('Linked as Lantern');
    expect(b?.dataset.action).toBe('discord');
    b?.click();
    expect(openSettings).toHaveBeenCalled();
  });

  it('turns to linked when a sign-in comes back, and says so', async () => {
    const client = fakeClient(null, { status: 'linked', name: 'Lantern' });
    const { ui, toast } = setup(client);
    const entry = ui?.titleEntry(vi.fn()) as HTMLElement;
    document.body.append(entry);
    expect(entry.textContent).toContain(DISCORD_COPY.link);
    await ui?.boot();
    expect(entry.textContent).toBe('Linked as Lantern');
    expect(toast).toHaveBeenCalledWith('Discord linked as Lantern.', 'success');
    entry.remove();
  });
});

describe('Discord in Settings', () => {
  it('linked: the name and Unlink, which unlinks and goes back to Link Discord', async () => {
    const client = fakeClient({ name: 'Lantern' });
    const { ui, toast } = setup(client);
    const section = ui?.settingsSection() as HTMLElement;
    document.body.append(section);
    expect(section.textContent).toContain('Linked as Lantern');
    const unlink = section.querySelector<HTMLButtonElement>('[data-action="unlink-discord"]');
    expect(unlink?.textContent).toBe(DISCORD_COPY.unlink);
    unlink?.click();
    await vi.waitFor(() => expect(client.unlink).toHaveBeenCalled());
    await vi.waitFor(() =>
      expect(section.querySelector('[data-action="link-discord"]')).not.toBeNull(),
    );
    expect(toast).toHaveBeenCalledWith(DISCORD_COPY.unlinkedToast, 'info');
    section.remove();
  });

  it('signed out: Link Discord asks first too', () => {
    const client = fakeClient();
    const { ui, shown } = setup(client);
    const section = ui?.settingsSection() as HTMLElement;
    section.querySelector<HTMLButtonElement>('[data-action="link-discord"]')?.click();
    expect(shown).toHaveLength(1);
    expect(client.signIn).not.toHaveBeenCalled();
  });
});
