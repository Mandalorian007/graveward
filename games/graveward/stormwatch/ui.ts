/**
 * Link Discord (docs/stormwatch.md): the title's top-level entry and Settings' Discord section,
 * built to match The Last Rune's. Nothing here exists while Stormwatch is off: `createDiscordUi`
 * returns null for a client that is not enabled, and the shell then passes nothing to the title
 * and Settings.
 *
 * Signed out, both say "Link Discord", which asks first (a short panel: what linking gives, and
 * that you come straight back) and then signs in through the hub, leaving the page. Linked, the
 * title says "Linked as <name>" and opens Settings; Settings says the same with "Unlink".
 *
 * Plain DOM in the UI lane's look (`gw-btn`, `gw-section`): no engine import beyond the client
 * seam, so it runs under happy-dom in unit tests.
 */
import { el } from '../ui/dom';
import type { LinkResult, StormwatchClient } from './client';

export const DISCORD_COPY = {
  link: 'Link Discord',
  /** Under the title's Link Discord: what linking gives, in one short line. */
  why: 'Your nights count in the ThunderClap Discord',
  linkedAs: (name: string | null) => (name ? `Linked as ${name}` : 'Discord linked'),
  heading: 'Discord',
  unlink: 'Unlink',
  unlinkNote: 'Unlink stops new nights counting for this Discord account. What you have stays.',
  confirmTitle: 'Link Discord',
  confirmBody:
    'You will sign in with Discord, then come straight back here. Your save stays on this device.',
  confirmGo: 'Go to Discord',
  cancel: 'Cancel',
  linkedToast: (name: string | null) => (name ? `Discord linked as ${name}.` : 'Discord linked.'),
  unlinkedToast: 'Discord unlinked.',
  unlinkError: 'Could not unlink just now. Try again in a moment.',
  endedToast: 'Discord is no longer linked here. You can link it again in Settings.',
  error: (code: string) =>
    code === 'access_denied' || code === 'cancelled'
      ? 'Discord sign-in was cancelled. Nothing changed.'
      : 'Could not link Discord just now. You can try again in Settings.',
} as const;

/** The confirm step: shown on the shell's panel stack, closed with the returned function. */
export interface ConfirmView {
  readonly element: HTMLElement;
  readonly focus: HTMLElement;
  readonly key: (code: string) => boolean;
}

export interface DiscordUiDeps {
  readonly client: StormwatchClient;
  /** Shows the confirm panel; returns its closer. */
  readonly show: (view: ConfirmView, label: string) => () => void;
  /** A short note at the edge of the screen. */
  readonly toast: (text: string, tone: 'info' | 'success' | 'warn') => void;
  /** Keeps the save before sign-in leaves the page. */
  readonly flush: () => void;
  readonly doc?: Document;
}

export interface DiscordUi {
  /** On boot: finish a sign-in that just came back, and say how it went. */
  boot(): Promise<void>;
  /** "Link Discord": the confirm, then the sign-in. */
  link(): void;
  /** The title's entry. Updates itself while it is in the page. */
  titleEntry(openSettings: () => void): HTMLElement;
  /** Settings' Discord section. Updates itself while it is in the page. */
  settingsSection(): HTMLElement;
}

/**
 * The few rules this needs, kept here so the UI lane's stylesheet is untouched: on the title the
 * entry's wrapper steps aside so its button sits in the menu like the others; the linked name is
 * pale gold, because it is yours.
 */
const STYLE = `
.gw-menu > .gw-discord { display: contents; }
.gw-discord-yours { color: var(--gw-gold); }
.gw-discord[data-section] { margin-top: calc(20 * var(--gw-u)); }
.gw-discord[data-section] .gw-field .gw-btn { min-height: 36px; padding-block: 4px; }
.gw-discord[data-section] .gw-discord-why { font-size: var(--gw-t-s); color: var(--gw-bone); }
`;

function ensureStyle(doc: Document): void {
  if (doc.getElementById('gw-discord-style')) return;
  const style = el(doc, 'style', '', STYLE);
  style.id = 'gw-discord-style';
  doc.head.append(style);
}

function btn(doc: Document, label: string, onClick: () => void, primary = false) {
  const b = el(doc, 'button', 'gw-btn', label);
  b.type = 'button';
  if (primary) b.dataset.primary = '';
  b.addEventListener('click', onClick);
  return b;
}

/** Null while Stormwatch is off: no entry, no section, nothing asked of the client. */
export function createDiscordUi(deps: DiscordUiDeps): DiscordUi | null {
  const { client } = deps;
  if (!client.enabled) return null;
  const doc = deps.doc ?? document;
  ensureStyle(doc);
  const views = new Set<() => void>();
  const refresh = () => {
    for (const fn of [...views]) fn();
  };

  /** A view that rebuilds its body on every change while it is in the page. */
  const live = (root: HTMLElement, render: () => HTMLElement[]): HTMLElement => {
    const draw = () => {
      if (!root.isConnected && root.dataset.drawn !== undefined) {
        views.delete(draw);
        return;
      }
      root.dataset.drawn = '';
      // Keep focus on the entry when it is redrawn under the player's hand.
      const hadFocus = root.contains(doc.activeElement);
      root.replaceChildren(...render());
      if (hadFocus) root.querySelector<HTMLElement>('button')?.focus();
    };
    views.add(draw);
    draw();
    return root;
  };

  function link(): void {
    let close: (() => void) | null = null;
    const root = el(doc, 'div', 'gw-root gw-panel');
    root.dataset.panel = 'discord-confirm';
    root.dataset.veil = '';
    const body = el(doc, 'div', 'gw-sheet gw-panel');
    body.append(el(doc, 'h2', 'gw-banner', DISCORD_COPY.confirmTitle));
    body.append(el(doc, 'p', 'gw-lede', DISCORD_COPY.confirmBody));
    const no = btn(doc, DISCORD_COPY.cancel, () => close?.());
    no.dataset.action = 'cancel';
    const go = btn(
      doc,
      DISCORD_COPY.confirmGo,
      () => {
        close?.();
        deps.flush();
        client.signIn();
      },
      true,
    );
    go.dataset.action = 'go-discord';
    const actions = el(doc, 'div', 'gw-actions');
    actions.append(no, go);
    body.append(actions);
    root.append(body);
    close = deps.show(
      {
        element: root,
        focus: go,
        key(code) {
          if (code !== 'Escape') return false;
          close?.();
          return true;
        },
      },
      DISCORD_COPY.confirmTitle,
    );
  }

  const say = (r: LinkResult) => {
    if (r.status === 'linked') deps.toast(DISCORD_COPY.linkedToast(r.name), 'success');
    else if (r.status === 'ended') deps.toast(DISCORD_COPY.endedToast, 'info');
    else if (r.status === 'error') deps.toast(DISCORD_COPY.error(r.code), 'warn');
  };

  return {
    async boot() {
      say(await client.completeSignIn());
      refresh();
    },
    link,
    titleEntry(openSettings) {
      const root = el(doc, 'div', 'gw-discord');
      return live(root, () => {
        const s = client.linked();
        if (s) {
          const b = btn(doc, '', () => openSettings());
          b.dataset.action = 'discord';
          b.setAttribute('aria-label', `${DISCORD_COPY.linkedAs(s.name)}. Discord settings`);
          // Gold: the name is yours.
          b.append(el(doc, 'span', 'gw-discord-yours', DISCORD_COPY.linkedAs(s.name)));
          return [b];
        }
        const b = btn(doc, DISCORD_COPY.link, () => link());
        b.dataset.action = 'link-discord';
        b.append(el(doc, 'span', 'gw-count', DISCORD_COPY.why));
        return [b];
      });
    },
    settingsSection() {
      // One heading and one row, like the other settings, so the panel grows by no more than a
      // short column already leaves free (it sits under Sound).
      const root = el(doc, 'div', 'gw-discord');
      root.dataset.section = 'discord';
      return live(root, () => {
        const head = el(doc, 'div', 'gw-section', DISCORD_COPY.heading);
        const row = el(doc, 'div', 'gw-field');
        const s = client.linked();
        if (s) {
          const status = el(doc, 'span', 'gw-discord-yours', DISCORD_COPY.linkedAs(s.name));
          status.dataset.discordStatus = '';
          const unlink = btn(doc, DISCORD_COPY.unlink, () => {
            client.unlink().then(
              () => {
                deps.toast(DISCORD_COPY.unlinkedToast, 'info');
                refresh();
              },
              () => deps.toast(DISCORD_COPY.unlinkError, 'warn'),
            );
          });
          unlink.dataset.action = 'unlink-discord';
          unlink.title = DISCORD_COPY.unlinkNote;
          row.append(status, unlink);
          return [head, row];
        }
        const go = btn(doc, DISCORD_COPY.link, () => link());
        go.dataset.action = 'link-discord';
        row.append(el(doc, 'span', 'gw-discord-why', DISCORD_COPY.why), go);
        return [head, row];
      });
    },
  };
}
