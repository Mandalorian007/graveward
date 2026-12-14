/**
 * The shell's panels on `ui.stack`: settings, and the small helpers the title, pause and end
 * scenes build theirs with. Plain words, sentence case, short.
 */
import {
  button,
  h,
  type PanelHandle,
  type PanelOptions,
  slider,
  toggle,
} from '@thunderclap-engine/engine/ui';
import type { GwCtx } from './ctx';
import type { Settings } from './save';
import { type SettingsController, VOLUME_BUSES, type VolumeBus } from './settings';

/** A themed panel of the shell (class `gw-panel` plus `className`). */
export function openPanel(ctx: GwCtx, opts: PanelOptions): PanelHandle {
  return ctx.ui.stack.push({
    ...opts,
    className: ['gw-panel', opts.className ?? ''].join(' ').trim(),
  });
}

/** A menu button, tagged `data-action` for tests and the touch layout. */
export function action(
  label: string,
  id: string,
  onClick: () => void,
  primary = false,
): HTMLButtonElement {
  const b = button(label, () => onClick(), primary ? { variant: 'primary' } : undefined);
  b.dataset.action = id;
  return b;
}

const VOLUME_LABEL: Record<VolumeBus, string> = {
  master: 'Volume',
  music: 'Music',
  sfx: 'Sounds',
};

const TOGGLES: readonly { key: keyof Settings; label: string }[] = [
  { key: 'screenShake', label: 'Screen shake' },
  { key: 'damageNumbers', label: 'Damage numbers' },
  { key: 'reducedFlashes', label: 'Fewer flashes' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Settings: three volumes, three display switches, and an honest line when this browser is not
 * keeping saves. Changes apply at once and are kept.
 */
export function openSettings(
  ctx: GwCtx,
  settings: SettingsController,
  persistent: boolean,
  onClose?: () => void,
): PanelHandle {
  const s = settings.get();
  const sound: HTMLElement[] = [h('h3', null, 'Sound')];
  for (const bus of VOLUME_BUSES) {
    const sl = slider(VOLUME_LABEL[bus], settings.volume(bus), (v) => settings.setVolume(bus, v), {
      min: 0,
      max: 1,
      step: 0.05,
      format: pct,
    });
    sl.input.dataset.setting = bus;
    sound.push(sl.element);
  }
  const screen: HTMLElement[] = [h('h3', null, 'Screen')];
  for (const t of TOGGLES) {
    const tg = toggle(t.label, s[t.key], (v) => settings.set(t.key, v));
    tg.input.dataset.setting = t.key;
    screen.push(tg.element);
  }
  const rows: HTMLElement[] = [
    h(
      'div',
      { class: 'gw-settings-cols' },
      h('div', { class: 'gw-settings-col' }, ...sound),
      h('div', { class: 'gw-settings-col' }, ...screen),
    ),
  ];
  if (!persistent) {
    rows.push(
      h(
        'p',
        { class: 'gw-note', 'data-warn': '' },
        'This browser is not keeping saves, so these settings last until you close the page.',
      ),
    );
  }
  let handle: PanelHandle | null = null;
  const done = action('Done', 'settings-done', () => handle?.close(), true);
  rows.push(h('div', { class: 'gw-row' }, done));
  handle = openPanel(ctx, {
    title: 'Settings',
    content: h('div', { class: 'gw-settings' }, ...rows),
    className: 'gw-settings-panel',
    initialFocus: done,
    onClose: () => onClose?.(),
  });
  return handle;
}

/** `m:ss` for a night's clock. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
