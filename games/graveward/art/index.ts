/**
 * C9: the world art. Owned by the art lane. M0 stub: draws nothing.
 *
 * Builds every mesh, material, light and the post look once in `createWorldArt`, then draws the
 * yard, the hero and the dead from the run's view each frame (no per-frame allocation).
 */
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import type { RunView } from '../rules/types';

export interface WorldArt {
  /** `alpha` is the loop's interpolation factor; `time` is seconds since the scene began. */
  draw(frame: Frame, camera: Camera, view: RunView, alpha: number, time: number): void;
  dispose(): void;
}

export function createWorldArt(_ctx: GwCtx): WorldArt {
  return { draw() {}, dispose() {} };
}
