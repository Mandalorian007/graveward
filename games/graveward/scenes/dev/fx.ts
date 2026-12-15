/**
 * Dev gallery for the fx lane: `?scene=fx`. Fx drawn over the real yard, crowd and Warden (art),
 * from either a fake run (every mark, ground kind, actor, warning and flash on a loop) or the
 * real rules played by the bot.
 *
 * URL:
 * - `mode=<all|states|ground|events|danger|<skill id>>`: the fake run. `n=<crowd size>` (default
 *   300 in `all`, 80 in the one-skill modes; given, it sizes both). `at=<seconds>` pauses it there.
 * - `mode=sim&seed=<seed>&t=<seconds>`: the real rules (`rules/run.ts`) with the bot
 *   (`rules/bot.ts`), fast-forwarded to `t` and paused there. `until=<cleave|slam|charge|toll|
 *   rise|beam|arc|rage|sealing>` keeps going past `t` (four minutes at most) until that is on
 *   screen. `god=0` lets the bot die (by default its life is topped up so any `t` is reachable).
 *   `stay=<n>` stays past that many dawns (default 3). `live=1` does not pause at `t`.
 * - `yard=0` draws stand-in capsules on a plain floor instead of the real art (also the fallback
 *   if the art fails to build). `fx=0` hides fx.
 * Keys: [ and ] cycle fake modes, C fires a chain flash, - and = shrink or grow the crowd,
 * P pauses or resumes.
 * Dev only: the dev scene glob never ships.
 */

import {
  createWorldArt,
  KIND_HEIGHT,
  KIND_RADIUS,
  WARDEN_HEIGHT,
  WARDEN_RADIUS,
  type WorldArt,
} from '@game/art';
import type { Scene } from '@thunderclap-engine/engine/core';
import { capsule, plane } from '@thunderclap-engine/engine/geom';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { createStandardMaterial, Lights } from '@thunderclap-engine/engine/render';
import { SolidBatch } from '../../fx/batch';
import { createFakeRun, FAKE_MODES, type FakeMode } from '../../fx/fake-view';
import { createFxOn } from '../../fx/index';
import type { GwCtx } from '../../game/ctx';
import { botChoice, botInput } from '../../rules/bot';
import { createSim } from '../../rules/run';
import type { RunEvent, RunInput, RunView } from '../../rules/types';

const STEP = 1 / 60;
/** Seconds of the fast-forward's tail that fx watches, so trails and flashes are mid-flight. */
const WARM = 2;

const CAM_DIST = 22;
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;

export default function fxGallery(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const simMode = q.get('mode') === 'sim';
  const qm = q.get('mode') as FakeMode | null;
  let modeIndex = Math.max(0, qm ? FAKE_MODES.indexOf(qm) : 0);
  let crowd = Math.max(0, Math.min(500, Number(q.get('n') ?? 300) || 0));
  // The one-skill modes keep their small crowd unless the URL (or the - and = keys) sizes it.
  let skillCrowd = q.has('n') ? crowd : 80;
  const run = createFakeRun(FAKE_MODES[modeIndex], crowd, skillCrowd);
  const fx = createFxOn(ctx.renderer, ctx.particles);
  const r = ctx.renderer;
  const events: RunEvent[] = [];

  // ---- the real rules, played by the bot ----
  const seed = q.get('sseed') ?? q.get('seed') ?? '1';
  const simTarget = Math.max(0, Number(q.get('t') ?? 60) || 0);
  const until = q.get('until');
  const god = q.get('god') !== '0';
  const live = q.get('live') === '1';
  let staysLeft = Math.max(0, Number(q.get('stay') ?? 3) || 0);
  // A whole number is the same night `?scene=night&seed=<n>` plays; `sseed=` gives a string seed.
  const numSeed = Number(seed);
  const simSeed = Number.isInteger(numSeed) && numSeed > 0 && !q.has('sseed') ? numSeed : seed;
  const sim = simMode ? createSim({ seed: simSeed, classId: 'warden' }) : null;
  const input: RunInput = { moveX: 0, moveZ: 0 };
  let simT = 0;
  let simDone = !simMode;
  let simEnded = '';
  const found = (v: RunView): boolean => {
    if (!until) return true;
    if (until === 'rage') return v.bossPhase >= 2;
    if (until === 'beam' || until === 'arc') return v.shrineFx.some((f) => f.kind === until);
    if (until === 'sealing') {
      return v.ground.some((g) => g.kind === 'open-grave' && g.ttl < 0.8 && g.ttl > 0.2);
    }
    // A warning far enough along to read, near enough to be on screen.
    return v.telegraphs.some(
      (g) =>
        g.kind === until &&
        g.t > 0.45 &&
        g.t < 0.9 &&
        Math.hypot(g.x - v.hero.x, g.z - v.hero.z) < 9,
    );
  };
  /** One fixed step of the real run. False once it cannot go on. */
  const simStep = (watch: boolean): boolean => {
    if (!sim) return false;
    const run = sim.run;
    for (let guard = 0; run.pending && guard < 16; guard++) {
      const p = run.pending;
      if (p.kind === 'ended') {
        simEnded = p.result.won ? 'left at dawn' : 'the Warden fell';
        return false;
      }
      if (p.kind === 'dawn' && staysLeft > 0) {
        staysLeft--;
        run.choose({ kind: 'stay' });
        continue;
      }
      const c = botChoice(run);
      if (!c) return false;
      run.choose(c);
    }
    if (god) sim.w.hero.hp = sim.w.hero.hpMax;
    run.step(botInput(run, input), STEP);
    simT += STEP;
    const n = run.drainEvents(events);
    if (watch) {
      fx.onEvents(events, n);
      fx.update(STEP);
    }
    return true;
  };

  // ---- the real yard, crowd and Warden behind fx (plain floor if art cannot be built) ----
  let art: WorldArt | null = null;
  let artNote = '';
  if (q.get('yard') !== '0') {
    try {
      art = createWorldArt(ctx);
    } catch (err) {
      art = null;
      artNote = `  art failed (${String(err)}): plain floor`;
    }
  }

  const deadMat = createStandardMaterial(r, {
    label: 'fx-dev-dead',
    roughness: 0.9,
    metallic: 0,
    baseColorFactor: [0.42, 0.4, 0.36, 1],
  });
  const groundMat = createStandardMaterial(r, {
    label: 'fx-dev-ground',
    roughness: 1,
    metallic: 0,
    baseColorFactor: [0.09, 0.085, 0.08, 1],
  });
  const body = r.createMesh({ ...capsule({ radius: 0.5, height: 2 }), label: 'fx-dev-capsule' });
  const ground = r.createMesh({ ...plane({ size: 90 }), label: 'fx-dev-ground' });
  const dead = new SolidBatch(r, body, deadMat, 520);
  const hero = new SolidBatch(r, body, deadMat, 1);
  const floor = new SolidBatch(r, ground, groundMat, 1, false);

  const lights = new Lights();
  lights.ambient.set([0.05, 0.06, 0.09]);
  lights.sun.direction = [0.4, -1, 0.3];
  lights.sun.color = [0.1, 0.12, 0.2];
  const eye = new Float32Array(3);
  const at = new Float32Array(3);
  let paused = false;
  const fxOff = q.get('fx') === '0';
  // `at=<s>`: pause the fake run at that time, for repeatable screenshots.
  let stopAt = Number(q.get('at') ?? 0) || 0;
  // God rays and floor mist are the shell's settings; here they are only put aside while the
  // gallery is open, and put back on exit.
  const plainPost = !art && q.get('post') !== 'default';
  const hadRays = ctx.post.settings.godRays.enabled;
  const hadMist = ctx.post.settings.mist.enabled;

  const overlay = document.createElement('div');
  overlay.id = 'fx-dev';
  overlay.style.cssText =
    'position:fixed;left:8px;top:8px;font:12px/1.4 monospace;color:#c8c4bc;' +
    'background:rgba(0,0,0,.55);padding:6px 8px;pointer-events:none;z-index:10;white-space:pre';
  let fpsFrames = 0;
  let fpsT0 = performance.now();
  let fps = 0;
  // Fx CPU time (events, update, draw) averaged over the last second, and the renderer's own.
  let fxMs = 0;
  let fxMsSum = 0;
  r.timingEvery = 30;
  const viewNow = (): RunView => (sim ? sim.run.view : run.view);
  const label = () => {
    const t = r.timing;
    const v = viewNow();
    const what = sim
      ? `sim seed ${seed}  t ${simT.toFixed(1)} s${simDone ? '' : ` (going to ${simTarget})`}` +
        `${simEnded ? `  ${simEnded}` : ''}  boss ${v.bossPhase}  tier ${v.tier}` +
        `  warnings ${v.telegraphs.length}`
      : `mode ${run.mode}`;
    const st = fx.stats;
    overlay.textContent =
      `fx gallery  ${what}  dead ${v.enemies.count}  fps ${fps.toFixed(0)}${artNote}\n` +
      `inst ${st.instances}  cover ${st.cover.toFixed(2)}  lights ${st.lights}  draws ${r.stats.drawCalls}` +
      `  fx cpu ${fxMs.toFixed(2)} ms  frame cpu ${t.cpuMs.toFixed(2)} ms` +
      `  gpu ${t.gpuMs.toFixed(2)} ms (${t.source})` +
      `${paused ? '  paused' : ''}\n[ ] mode   C chain   - = crowd   P pause`;
    overlay.dataset.fps = fps.toFixed(1);
    overlay.dataset.inst = String(st.instances);
    overlay.dataset.cover = st.cover.toFixed(3);
    overlay.dataset.fxMs = fxMs.toFixed(3);
    overlay.dataset.cpuMs = t.cpuMs.toFixed(3);
    overlay.dataset.gpuMs = t.gpuMs.toFixed(3);
    overlay.dataset.gpuSource = t.source;
    overlay.dataset.mode = sim ? 'sim' : run.mode;
    overlay.dataset.ready = simDone ? '1' : '0';
    overlay.dataset.simT = simT.toFixed(2);
    overlay.dataset.paused = paused ? '1' : '0';
    overlay.dataset.art = art ? '1' : '0';
    overlay.id = 'fx-dev';
  };

  const setMode = (i: number) => {
    modeIndex = (i + FAKE_MODES.length) % FAKE_MODES.length;
    run.setMode(FAKE_MODES[modeIndex]!, crowd, skillCrowd);
    label();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'KeyP') paused = !paused;
    else if (sim) return;
    else if (e.code === 'BracketRight') setMode(modeIndex + 1);
    else if (e.code === 'BracketLeft') setMode(modeIndex - 1);
    else if (e.code === 'KeyC') run.chainNow(true);
    else if (e.code === 'Equal') {
      crowd = Math.min(500, crowd + 50);
      skillCrowd = crowd;
      setMode(modeIndex);
    } else if (e.code === 'Minus') {
      crowd = Math.max(0, crowd - 50);
      skillCrowd = crowd;
      setMode(modeIndex);
    }
  };

  const resize = () => {
    const { width, height } = ctx.surface.backbuffer;
    ctx.camera.setPerspective((40 * Math.PI) / 180, width / Math.max(1, height), 0.5, 160);
  };

  return {
    name: 'fx-gallery',
    enter() {
      ctx.surface.onResize(resize);
      resize();
      if (plainPost) ctx.post.set({ godRays: { enabled: false }, mist: { enabled: false } });
      document.body.appendChild(overlay);
      window.addEventListener('keydown', onKey);
      label();
    },
    exit() {
      window.removeEventListener('keydown', onKey);
      overlay.remove();
      if (plainPost) ctx.post.set({ godRays: { enabled: hadRays }, mist: { enabled: hadMist } });
      fx.dispose();
      art?.dispose();
      dead.dispose();
      hero.dispose();
      floor.dispose();
    },
    update(dt) {
      if (sim && !simDone) {
        // Fast-forward in slices so the page stays alive; fx joins for the last two seconds.
        const t0 = performance.now();
        while (performance.now() - t0 < 24) {
          const past = simT >= simTarget;
          if ((past && found(sim.run.view)) || simT >= simTarget + 240) simDone = true;
          else if (!simStep(simT >= simTarget - WARM)) simDone = true;
          if (simDone) break;
        }
        if (simDone) {
          paused = !live;
          label();
        }
        return;
      }
      if (paused) return;
      if (sim) {
        const t0 = performance.now();
        simStep(true);
        fxMsSum += performance.now() - t0;
        return;
      }
      run.step(dt);
      const n = run.drainEvents(events);
      const t0 = performance.now();
      fx.onEvents(events, n);
      fx.update(dt);
      fxMsSum += performance.now() - t0;
      if (stopAt > 0 && run.time >= stopAt) {
        stopAt = 0;
        paused = true;
        label();
      }
    },
    render(frame, camera, alpha) {
      fpsFrames++;
      const now = performance.now();
      if (now - fpsT0 >= 1000) {
        fps = (fpsFrames * 1000) / (now - fpsT0);
        fxMs = fxMsSum / Math.max(1, fpsFrames);
        fxMsSum = 0;
        fpsFrames = 0;
        fpsT0 = now;
        label();
      }
      frame.clear(0.03, 0.035, 0.05);
      frame.lights = lights;
      const v = viewNow();
      at[0] = v.hero.x;
      at[1] = 0;
      at[2] = v.hero.z;
      const flat = CAM_DIST * Math.cos(CAM_PITCH);
      eye[0] = v.hero.x - flat * Math.sin(CAM_YAW);
      eye[1] = CAM_DIST * Math.sin(CAM_PITCH);
      eye[2] = v.hero.z + flat * Math.cos(CAM_YAW);
      camera.lookAt(eye, at);

      if (art) {
        // Art sets the frame's lights; fx adds its own after.
        art.draw(frame, camera, v, alpha, now / 1000);
        const t1 = performance.now();
        if (!fxOff && simDone) fx.draw(frame, camera, v, alpha);
        fxMsSum += performance.now() - t1;
        return;
      }
      floor.begin();
      floor.color(1, 1, 1, 1, 0);
      floor.put(0, 0, 0, 0, 0, 0, 1, 1, 1);
      floor.draw(frame);
      const e = v.enemies;
      dead.begin();
      dead.color(1, 1, 1, 1, 0);
      for (let i = 0; i < e.count; i++) {
        const k = e.kind[i]!;
        const h = KIND_HEIGHT[k] ?? 1.8;
        const rad = KIND_RADIUS[k] ?? 0.5;
        // The capsule is 2 tall and 1 wide at scale 1, centred.
        dead.put(e.x[i]!, h * 0.5, e.z[i]!, e.yaw[i]!, 0, 0, rad * 2, h * 0.5, rad * 2);
      }
      dead.draw(frame);
      hero.begin();
      // A pale stand-in, so the screen centre can be judged under bells, rings and lights.
      hero.color(1.6, 1.5, 1.3, 1, 0.12);
      hero.put(
        v.hero.x,
        WARDEN_HEIGHT * 0.5,
        v.hero.z,
        0,
        0,
        0,
        WARDEN_RADIUS * 2,
        WARDEN_HEIGHT * 0.5,
        WARDEN_RADIUS * 2,
      );
      hero.draw(frame);
      const t0 = performance.now();
      if (!fxOff && simDone) fx.draw(frame, camera, v, alpha);
      fxMsSum += performance.now() - t0;
    },
  };
}
