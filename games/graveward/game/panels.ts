/**
 * The shell's side of the menus. The panels themselves are the HUD lane's (`ui/menus.ts`,
 * `ui/panels.ts`); this opens them on the engine's panel stack with `showPanel` and ties them to
 * the settings and the save. Nothing here builds a screen of its own.
 */
import { settingsPanel, showPanel } from '../ui';
import type { GwCtx } from './ctx';
import type { SettingsController } from './settings';

/**
 * Settings: three volumes, shake, two display switches, and an honest line when this browser is
 * not keeping saves. Changes apply at once and are kept. Back or Esc closes it. Returns a closer.
 */
export function openSettings(
  ctx: GwCtx,
  settings: SettingsController,
  persistent: boolean,
  discord: HTMLElement | null = null,
): () => void {
  let close: (() => void) | null = null;
  const view = settingsPanel({
    values: settings.values(),
    persistent,
    discord,
    onChange: (patch) => settings.patch(patch),
    onBack: () => close?.(),
  });
  close = showPanel(ctx, view, { label: 'Settings' });
  return close;
}

/** `m:ss` for a night's clock. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
