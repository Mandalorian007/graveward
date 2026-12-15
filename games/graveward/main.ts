/**
 * Boot: the engine, then the shell (game/shell.ts), which opens the title.
 *
 * Dev routes (inert in production builds):
 *   ?scene=<name>   open `scenes/dev/<name>.ts` (each lane adds its own; no registration)
 *   ?scene=night    straight into a night (with ?seed=, ?bot=1, ?speed=N)
 *   ?seed=<n>       the night's seed (also for "Begin the night")
 *   ?bot=1          the rules bot walks and picks; no choice panels
 *   ?class=<id>     who walks (warden, lamplighter, ossuarist): ?scene=night starts as them; the choice opens on them
 *   ?bot=walk       the rules bot walks; every choice still opens its panel
 *   ?speed=<n>      run n fixed steps per tick (1..64); `__gw.speed(n)` changes it mid-night
 *   ?perf=1         the frame meter's overlay (game/perf.ts); `__gw.perf.report()` has the numbers
 *   ?nogpu          show the unsupported-WebGPU screen
 *   window.__gw     state(), the flow and the ctx (game/dev.ts)
 *
 * `#app` carries `data-version` (package version + short commit), `data-ready="true"` once the
 * first scene is up, and `data-scene` (title, night, end) plus `data-paused` for the tests.
 */
import './game/fonts';
import { createGame, installCrashScreen } from '@thunderclap-engine/engine';
import type { Scene } from '@thunderclap-engine/engine/core';
import { createWebHost } from '@thunderclap-engine/engine/host';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { paintGroundEarly } from './art/ground-bake';
import { isClassId } from './content/classes';
import type { GwCtx } from './game/ctx';
import { createPacing } from './game/pacing';
import { type DevLevers, engineOptions, GAME_TITLE, type GwEngine, startShell } from './game/shell';
import type { ClassId } from './rules/types';

type DevSceneModule = { default: (ctx: GwCtx) => Scene<unknown, Frame, Camera> };

async function main(root: HTMLElement): Promise<void> {
  performance.mark('gw:main');
  const query = new URLSearchParams(location.search);
  let levers: DevLevers | null = null;
  let devScene: string | null = null;
  let noGpu = false;
  if (import.meta.env.DEV) {
    const seed = Number(query.get('seed'));
    devScene = query.get('scene');
    noGpu = query.has('nogpu');
    levers = {
      seed: Number.isFinite(seed) && seed > 0 ? Math.floor(seed) : undefined,
      bot: query.get('bot') === '1' ? 'full' : query.get('bot') === 'walk' ? 'walk' : null,
      speed: Number(query.get('speed')) || 1,
      perf: query.get('perf') === '1',
      night: devScene === 'night',
      devScene: devScene !== null && devScene !== 'night',
      heroClass: isClassId(query.get('class')) ? (query.get('class') as ClassId) : undefined,
    };
  }

  // The game drives the loop from the display's own frame times (game/pacing.ts).
  const pacing = createPacing(createWebHost());
  const engine = (await createGame(
    engineOptions(root, { forceUnsupported: noGpu, host: pacing.host }),
  )) as GwEngine | null;
  // No WebGPU: the engine has already shown its screen.
  if (!engine) {
    dropBootShell();
    return;
  }
  performance.mark('gw:engine');
  pacing.attach(engine.loop);
  // The ground's sheets, painted in workers since the script started: the title's yard needs them.
  await ground;
  performance.mark('gw:ground');

  const shell = startShell(engine, root, levers, pacing);
  performance.mark('gw:shell');

  if (import.meta.env.DEV && devScene && devScene !== 'night') {
    const mods = import.meta.glob<DevSceneModule>('./scenes/dev/*.ts');
    const load = mods[`./scenes/dev/${devScene}.ts`];
    if (load) {
      const scene = (await load()).default(shell.ctx);
      engine.stack.clear();
      await engine.stack.push(scene);
      root.dataset.scene = `dev:${devScene}`;
    } else {
      console.warn(`no dev scene "${devScene}"; known: ${Object.keys(mods).join(', ')}`);
    }
  }

  engine.loop.start();
  dropBootShell();
  root.dataset.ready = 'true';
  performance.mark('gw:ready');
}

/** The HTML's own title and loading line (index.html), up until the game draws. */
function dropBootShell(): void {
  document.getElementById('gw-boot')?.remove();
}

// Start painting the ground first: it runs on other cores while the engine and the GPU come up.
const ground = paintGroundEarly();
const root = document.getElementById('app');
if (!root) throw new Error('#app missing');
// Which build this is, for a bug report and for the tests ("0.0.1+abc1234").
root.dataset.version = __APP_VERSION__;
main(root).catch((err: unknown) => {
  console.error(err);
  dropBootShell();
  // The engine shows its own message for the cases it knows; anything else gets the crash card.
  if (root.querySelector('.engine-msg')) return;
  const card = installCrashScreen({ root, title: GAME_TITLE, reload: () => location.reload() });
  card.report(err, { fatal: true });
  card.dispose();
});
