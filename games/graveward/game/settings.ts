/**
 * The settings in force: the display settings from the save, the volumes from the engine's audio
 * mixer (which persists them itself under the game id). One place reads and writes both, and
 * mirrors the display settings onto the overlay root for CSS:
 *
 *   data-damage-numbers="off"   hide floating damage numbers
 *   data-reduced-flashes        fewer, softer full-screen flashes
 *   data-screen-shake="off"     no camera shake
 *
 * `adaptive` ("Lower detail when slow") has no CSS: the shell hands it to game/quality.ts.
 *
 * `values()` and `patch()` speak the settings panel's shape (`ui/menus.ts` `SettingsValues`).
 * The Sounds slider moves the `sfx` and `ui` buses together: a menu click is a sound too.
 */
import type { BusName } from '@thunderclap-engine/engine/audio';
import type { SettingsValues } from '../ui';
import type { GwSettingsView } from './ctx';
import type { GwSave } from './save';

/** The slice of the engine's audio this uses. */
export interface SettingsAudio {
  readonly settings: Readonly<Record<string, { volume: number }>>;
  setVolume(bus: BusName, volume: number): void;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export class SettingsController {
  private readonly listeners = new Set<(s: GwSettingsView) => void>();
  /** One object, rewritten on change: `get()` is read in the night's render and must not allocate. */
  private readonly view = {
    screenShake: true,
    shake: 1,
    damageNumbers: true,
    reducedFlashes: false,
  };
  private adaptiveOn = true;

  constructor(
    private readonly save: Pick<GwSave, 'get' | 'update'>,
    private readonly audio: SettingsAudio,
    private readonly root: HTMLElement | null,
  ) {
    // The menus' clicks follow the Sounds slider from the first boot on.
    this.audio.setVolume('ui', this.volume('sfx'));
    this.apply();
  }

  get(): GwSettingsView {
    return this.view;
  }

  /** Everything the settings panel shows. */
  values(): SettingsValues {
    const s = this.save.get().settings;
    return {
      master: this.volume('master'),
      music: this.volume('music'),
      sfx: this.volume('sfx'),
      shake: s.shake,
      damageNumbers: s.damageNumbers,
      reducedFlashes: s.reducedFlashes,
      adaptive: s.adaptive,
    };
  }

  /** Whether the picture's detail follows the frame rate. */
  get adaptive(): boolean {
    return this.adaptiveOn;
  }

  /** A change from the settings panel: applied at once and kept. */
  patch(p: Partial<SettingsValues>): void {
    if (p.master !== undefined) this.audio.setVolume('master', clamp01(p.master));
    if (p.music !== undefined) this.audio.setVolume('music', clamp01(p.music));
    if (p.sfx !== undefined) {
      this.audio.setVolume('sfx', clamp01(p.sfx));
      this.audio.setVolume('ui', clamp01(p.sfx));
    }
    if (
      p.shake === undefined &&
      p.damageNumbers === undefined &&
      p.reducedFlashes === undefined &&
      p.adaptive === undefined
    ) {
      return;
    }
    this.save.update((d) => {
      if (p.shake !== undefined) d.settings.shake = clamp01(p.shake);
      if (p.damageNumbers !== undefined) d.settings.damageNumbers = p.damageNumbers;
      if (p.reducedFlashes !== undefined) d.settings.reducedFlashes = p.reducedFlashes;
      if (p.adaptive !== undefined) d.settings.adaptive = p.adaptive;
      return d;
    });
    this.apply();
  }

  volume(bus: BusName): number {
    return this.audio.settings[bus]?.volume ?? 1;
  }

  onChange(fn: (s: GwSettingsView) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  apply(): void {
    const s = this.save.get().settings;
    const v = this.view;
    v.shake = s.shake;
    v.screenShake = s.shake > 0;
    v.damageNumbers = s.damageNumbers;
    v.reducedFlashes = s.reducedFlashes;
    this.adaptiveOn = s.adaptive;
    const root = this.root;
    if (root) {
      if (v.damageNumbers) delete root.dataset.damageNumbers;
      else root.dataset.damageNumbers = 'off';
      if (v.screenShake) delete root.dataset.screenShake;
      else root.dataset.screenShake = 'off';
      root.toggleAttribute('data-reduced-flashes', v.reducedFlashes);
    }
    for (const fn of this.listeners) fn(v);
  }
}
