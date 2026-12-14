/**
 * Boot (M0, PM). Owned by the shell lane from wave 1, which grows this into the real flow
 * (title, settings, save, pause, touch, crash screen). Kept small on purpose.
 *
 * Dev only: `?scene=<name>` opens `scenes/dev/<name>.ts` (each lane adds its own gallery there;
 * no registration needed), `?seed=<s>` seeds the night.
 */
import { createGame } from '@thunderclap-engine/engine';
import type { Scene } from '@thunderclap-engine/engine/core';
import { withParticles } from '@thunderclap-engine/engine/kit';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { Action, GwCtx } from './game/ctx';
import { createNightScene } from './scenes/night';

type DevSceneModule = { default: (ctx: GwCtx) => Scene<unknown, Frame, Camera> };

async function main(): Promise<void> {
  const root = document.getElementById('app') as HTMLElement;
  const ctx = (await createGame<Action>({
    root,
    title: 'Graveward',
    design: { width: 1920, height: 1080 },
    crash: true,
    post: {
      bloom: { enabled: true, intensity: 0.8, threshold: 1.0, knee: 0.5 },
      vignette: { enabled: true, intensity: 0.55, radius: 0.55, softness: 0.55 },
      grade: { enabled: true, tonemap: 'aces', exposure: 1.0 },
    },
    particles: withParticles({ space: 'world', blend: 'additive', capacity: 8192, floorY: 0 }),
    input: {
      bindings: {
        left: [{ key: 'KeyA' }, { key: 'ArrowLeft' }, { padAxis: 0, dir: -1, threshold: 0.2 }],
        right: [{ key: 'KeyD' }, { key: 'ArrowRight' }, { padAxis: 0, dir: 1, threshold: 0.2 }],
        up: [{ key: 'KeyW' }, { key: 'ArrowUp' }, { padAxis: 1, dir: -1, threshold: 0.2 }],
        down: [{ key: 'KeyS' }, { key: 'ArrowDown' }, { padAxis: 1, dir: 1, threshold: 0.2 }],
        pause: [{ key: 'Escape' }, { key: 'KeyP' }, { padButton: 9 }],
        confirm: [{ key: 'Enter' }, { key: 'Space' }, { padButton: 0 }],
        back: [{ key: 'Backspace' }, { padButton: 1 }],
        reroll: [{ key: 'KeyR' }, { padButton: 2 }],
        banish: [{ key: 'KeyB' }, { padButton: 3 }],
      },
    },
  })) as GwCtx | null;
  if (!ctx) return; // no WebGPU: the engine already shows its screen

  const q = new URLSearchParams(location.search);
  let scene: Scene<unknown, Frame, Camera> | null = null;
  if (import.meta.env.DEV && q.get('scene')) {
    const mods = import.meta.glob<DevSceneModule>('./scenes/dev/*.ts');
    const load = mods[`./scenes/dev/${q.get('scene')}.ts`];
    if (load) scene = (await load()).default(ctx);
    else console.warn(`no dev scene "${q.get('scene')}"; known: ${Object.keys(mods).join(', ')}`);
  }
  ctx.stack.push(
    scene ?? createNightScene(ctx, { seed: (import.meta.env.DEV && q.get('seed')) || Date.now() }),
  );
  ctx.loop.start();
}

main().catch((err) => {
  console.error(err);
});
