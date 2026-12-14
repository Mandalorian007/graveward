/**
 * C8: the game context every module receives. Owned by the shell lane, which builds it in
 * `main.ts` (createGame + flow + save + settings). Other lanes may only read it. Adding fields
 * is fine; renaming or removing one needs the PM.
 */
import type { EngineCtx, KitParticleFields } from '@thunderclap-engine/engine';

/** Input actions (bindings live in game/input.ts, shell lane). Movement is the only verb. */
export type Action =
  'up' | 'down' | 'left' | 'right' | 'pause' | 'confirm' | 'back' | 'reroll' | 'banish';

/**
 * The player's display settings, as other lanes read them. Also mirrored on the overlay root as
 * attributes for CSS: `data-damage-numbers="off"`, `data-reduced-flashes`, `data-screen-shake="off"`.
 */
export interface GwSettingsView {
  /** True when `shake` is above zero. */
  readonly screenShake: boolean;
  /** How hard the camera shakes, 0 (off) to 1 (full). */
  readonly shake: number;
  readonly damageNumbers: boolean;
  readonly reducedFlashes: boolean;
}

export type GwCtx = EngineCtx<Action> &
  KitParticleFields & {
    /**
     * The settings in force (read them when used, they change from the settings panel). Optional
     * so a test can hand any lane a bare engine ctx; the game always sets it.
     */
    readonly settings?: {
      get(): GwSettingsView;
      /** Fires after every change. Returns the undo. */
      onChange?(fn: (s: GwSettingsView) => void): () => void;
    };
  };
