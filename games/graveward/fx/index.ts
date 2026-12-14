/**
 * C10: skill and state visuals. Owned by the fx lane. M0 stub: draws nothing.
 *
 * Draws `view.actors` (wheels, nails, coffins, ravens...), `view.ground` (graves, candles,
 * plots...), the four state marks over enemies, shards, hit sparks, and reacts to run events
 * (cast, hit, kill, chain). Pooled: no per-frame allocation.
 */
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import type { RunEvent, RunView } from '../rules/types';

export interface Fx {
  /** Events drained from the run this tick; only `events[0..count-1]` are valid. */
  onEvents(events: readonly RunEvent[], count: number): void;
  update(dt: number): void;
  draw(frame: Frame, camera: Camera, view: RunView, alpha: number): void;
  dispose(): void;
}

export function createFx(_ctx: GwCtx): Fx {
  return { onEvents() {}, update() {}, draw() {}, dispose() {} };
}
