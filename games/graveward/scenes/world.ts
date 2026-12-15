/**
 * The one world art of the session: the yard, the dead and the Warden, built once and drawn by
 * the title, every night and the end. Building it (geometry, the ground bake, every material)
 * takes most of a second of one frame, so it is made behind the title the first time and never
 * again: a night starts, and a night ends, with no freeze. It is never disposed; it lives as
 * long as the renderer (one per page).
 */
import { PostStack } from '@thunderclap-engine/engine/post';
import { createWorldArt, NIGHT_POST, type WorldArtParts } from '../art';
import type { GwCtx } from '../game/ctx';

const shared = new WeakMap<object, WorldArtParts>();

/**
 * The session's world art, reset for a new scene (`dawn`: where first light starts, 0..1), with
 * the night's post look laid over the stack again. Callers must not dispose it.
 */
export function worldArt(ctx: GwCtx, dawn = 0): WorldArtParts {
  let art = shared.get(ctx.renderer);
  if (!art) {
    performance.mark('gw:world');
    art = createWorldArt(ctx);
    performance.measure('gw:world', 'gw:world');
    shared.set(ctx.renderer, art);
  } else {
    const post = ctx.renderer.post;
    if (post instanceof PostStack) post.set(NIGHT_POST);
  }
  art.reset(dawn);
  return art;
}
