/**
 * The night's post look, set in one place. It starts from the art lane's `NIGHT_POST` (god rays
 * off: they smear every additive state glow toward the top of the screen; a cool grade) and
 * thins the floor mist to what the fx lane's marks were tuned against, so a state mark in the
 * bottom third of the screen keeps its own colour. Bloom, vignette and tonemap come from
 * `engineOptions` (`game/shell.ts`).
 *
 * The night and the backdrop call this after `createWorldArt`, so it holds whether or not art
 * also lays `NIGHT_POST` down.
 */
import { type PostSettingsPatch, PostStack } from '@thunderclap-engine/engine/post';
import { NIGHT_POST } from '../art';
import type { GwCtx } from './ctx';

export const NIGHT_LOOK: PostSettingsPatch = {
  ...NIGHT_POST,
  godRays: { enabled: false },
  mist: { ...NIGHT_POST.mist, density: 0.15, top: 0.85, bottom: 1, lightScatter: 0 },
};

export function applyNightLook(ctx: GwCtx): void {
  const post = ctx.renderer.post;
  if (post instanceof PostStack) post.set(NIGHT_LOOK);
}
