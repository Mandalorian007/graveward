/**
 * The settings in force: the display settings from the save, the volumes from the engine's audio
 * mixer (which persists them itself under the game id). One place reads and writes both, and
 * mirrors the display settings onto the overlay root for CSS:
 *
 *   data-damage-numbers="off"   hide floating damage numbers
 *   data-reduced-flashes        fewer, softer full-screen flashes
 *   data-screen-shake="off"     no camera shake
 */
import type { BusName } from '@thunderclap-engine/engine/audio';
import type { GwSettingsView } from './ctx';
import type { GwSave, Settings } from './save';

export type VolumeBus = Extract<BusName, 'master' | 'music' | 'sfx'>;
export const VOLUME_BUSES: readonly VolumeBus[] = ['master', 'music', 'sfx'];

/** The slice of the engine's audio this uses. */
export interface SettingsAudio {
  readonly settings: Readonly<Record<string, { volume: number }>>;
  setVolume(bus: VolumeBus, volume: number): void;
}

export class SettingsController {
  private readonly listeners = new Set<(s: GwSettingsView) => void>();

  constructor(
    private readonly save: Pick<GwSave, 'get' | 'update'>,
    private readonly audio: SettingsAudio,
    private readonly root: HTMLElement | null,
  ) {
    this.apply();
  }

  get(): GwSettingsView {
    return this.save.get().settings;
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.save.update((d) => {
      d.settings[key] = value;
      return d;
    });
    this.apply();
  }

  volume(bus: VolumeBus): number {
    return this.audio.settings[bus]?.volume ?? 1;
  }

  setVolume(bus: VolumeBus, v: number): void {
    this.audio.setVolume(bus, Math.min(1, Math.max(0, v)));
  }

  onChange(fn: (s: GwSettingsView) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  apply(): void {
    const s = this.get();
    const root = this.root;
    if (root) {
      if (s.damageNumbers) delete root.dataset.damageNumbers;
      else root.dataset.damageNumbers = 'off';
      if (s.screenShake) delete root.dataset.screenShake;
      else root.dataset.screenShake = 'off';
      root.toggleAttribute('data-reduced-flashes', s.reducedFlashes);
    }
    for (const fn of this.listeners) fn(s);
  }
}
