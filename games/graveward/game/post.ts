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

/** How much brighter the grade is at full dawn than in the night. */
export const DAWN_EXPOSURE = 0.15;
const NIGHT_EXPOSURE = NIGHT_LOOK.grade?.exposure ?? 1;

/**
 * First light lifts the whole picture: `dawn` is the art lane's 0..1 (`art.dawn`). Writes one
 * number into the live settings; call it every frame after `art.draw`.
 */
export function setDawnLook(ctx: GwCtx, dawn: number): void {
  const post = ctx.renderer.post;
  if (post instanceof PostStack) {
    post.settings.grade.exposure = NIGHT_EXPOSURE + DAWN_EXPOSURE * dawn;
  }
}

/**
 * Make and warm every post pass that is off now (the engine's `warmAll`), on a still screen: the
 * title, or the dusk rite when the night is entered without one. Left to the engine, the passes
 * the night never turns on (FXAA, outline, AO, DOF, TAA, SSR, motion blur, the upscale the
 * resolution governor may need) were compiled one a frame some 120 frames into the night, nine
 * pipelines in play (measured, scripts/perf-boss.mjs). Does nothing once they are warm.
 */
export function warmPostPasses(ctx: GwCtx): void {
  const post = ctx.renderer.post;
  if (post instanceof PostStack && post.coldPasses > 0) {
    performance.mark('gw:warm-post');
    post.warmAll();
    performance.measure('gw:warm-post', 'gw:warm-post');
  }
}
