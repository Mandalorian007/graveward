/**
 * C8: the game context every module receives. Owned by the shell lane, which builds it in
 * `main.ts` (createGame + flow + save + settings). Other lanes may only read it. Adding fields
 * is fine; renaming or removing one needs the PM.
 */
import type { EngineCtx, KitParticleFields } from '@thunderclap-engine/engine';

/** Input actions (bindings live in game/input.ts, shell lane). Movement is the only verb. */
export type Action =
  'up' | 'down' | 'left' | 'right' | 'pause' | 'confirm' | 'back' | 'reroll' | 'banish';

export type GwCtx = EngineCtx<Action> & KitParticleFields;
