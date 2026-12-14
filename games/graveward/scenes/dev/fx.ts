/**
 * Dev gallery for the fx lane: `?scene=fx`. A fake run (no rules) under the night camera with
 * stand-in capsules for the dead, so every state mark, ground kind, skill actor and chain flash
 * can be seen and timed.
 *
 * URL: `mode=<all|states|ground|events|<skill id>>`, `n=<crowd size>` (default 300 in `all`, 80
 * in the one-skill modes; given, it sizes both). `at=<seconds>` pauses the fake run at that time
 * (repeatable screenshots). `fx=0` hides fx. `post=default` keeps the engine's default god rays
 * and floor mist, which this scene otherwise turns off: the rays smear every additive mark into
 * streaks and the mist hides the marks in the bottom third of the screen.
 * Keys: [ and ] cycle modes, C fires a chain flash, - and = shrink or grow the crowd, P pauses.
 * Dev only: the dev scene glob never ships.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import { capsule, plane } from '@thunderclap-engine/engine/geom';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { createStandardMaterial, Lights } from '@thunderclap-engine/engine/render';
import { SolidBatch } from '../../fx/batch';
import { createFakeRun, FAKE_MODES, type FakeMode } from '../../fx/fake-view';
import { createFx } from '../../fx/index';
import { KIND_HEIGHT, KIND_RADIUS } from '../../fx/palette';
import type { GwCtx } from '../../game/ctx';
import type { RunEvent } from '../../rules/types';

const CAM_DIST = 22;
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;

export default function fxGallery(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const qm = q.get('mode') as FakeMode | null;
  let modeIndex = Math.max(0, qm ? FAKE_MODES.indexOf(qm) : 0);
  let crowd = Math.max(0, Math.min(500, Number(q.get('n') ?? 300) || 0));
  // The one-skill modes keep their small crowd unless the URL (or the - and = keys) sizes it.
  let skillCrowd = q.has('n') ? crowd : 80;
  const run = createFakeRun(FAKE_MODES[modeIndex], crowd, skillCrowd);
  const fx = createFx(ctx);
  const r = ctx.renderer;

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
  const events: RunEvent[] = [];
  const eye = new Float32Array(3);
  const at = new Float32Array(3);
  let paused = false;
  const fxOff = q.get('fx') === '0';
  // `at=<s>`: pause the fake run at that time, for repeatable screenshots.
  let stopAt = Number(q.get('at') ?? 0) || 0;
  // God rays and floor mist are the shell's settings; here they are only put aside while the
  // gallery is open, and put back on exit.
  const plainPost = q.get('post') !== 'default';
  const hadRays = ctx.post.settings.godRays.enabled;
  const hadMist = ctx.post.settings.mist.enabled;

  const overlay = document.createElement('div');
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
  const label = () => {
    const t = r.timing;
    overlay.textContent =
      `fx gallery  mode ${run.mode}  dead ${run.view.enemies.count}  fps ${fps.toFixed(0)}` +
      `  fx cpu ${fxMs.toFixed(2)} ms  frame cpu ${t.cpuMs.toFixed(2)} ms` +
      `  gpu ${t.gpuMs.toFixed(2)} ms (${t.source})` +
      `${paused ? '  paused' : ''}\n[ ] mode   C chain   - = crowd   P pause`;
    overlay.dataset.fps = fps.toFixed(1);
    overlay.dataset.fxMs = fxMs.toFixed(3);
    overlay.dataset.cpuMs = t.cpuMs.toFixed(3);
    overlay.dataset.gpuMs = t.gpuMs.toFixed(3);
    overlay.dataset.gpuSource = t.source;
    overlay.dataset.mode = run.mode;
    overlay.id = 'fx-dev';
  };

  const setMode = (i: number) => {
    modeIndex = (i + FAKE_MODES.length) % FAKE_MODES.length;
    run.setMode(FAKE_MODES[modeIndex]!, crowd, skillCrowd);
    label();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'BracketRight') setMode(modeIndex + 1);
    else if (e.code === 'BracketLeft') setMode(modeIndex - 1);
    else if (e.code === 'KeyC') run.chainNow(true);
    else if (e.code === 'KeyP') paused = !paused;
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
      dead.dispose();
      hero.dispose();
      floor.dispose();
    },
    update(dt) {
      if (paused) return;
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
      const v = run.view;
      at[0] = v.hero.x;
      at[1] = 0;
      at[2] = v.hero.z;
      const flat = CAM_DIST * Math.cos(CAM_PITCH);
      eye[0] = v.hero.x - flat * Math.sin(CAM_YAW);
      eye[1] = CAM_DIST * Math.sin(CAM_PITCH);
      eye[2] = v.hero.z + flat * Math.cos(CAM_YAW);
      camera.lookAt(eye, at);

      floor.begin();
      floor.color(1, 1, 1, 1, 0);
      floor.put(0, 0, 0, 0, 0, 0, 1, 1, 1);
      floor.draw(frame);
      const e = v.enemies;
      dead.begin();
      dead.color(1, 1, 1, 1, 0);
      for (let i = 0; i < e.count; i++) {
        const k = e.kind[i]!;
        const h = KIND_HEIGHT[k]!;
        const rad = KIND_RADIUS[k]!;
        // The capsule is 2 tall and 1 wide at scale 1, centred.
        dead.put(e.x[i]!, h * 0.5, e.z[i]!, e.yaw[i]!, 0, 0, rad * 2, h * 0.5, rad * 2);
      }
      dead.draw(frame);
      hero.begin();
      // A pale stand-in, so the screen centre can be judged under bells, rings and lights.
      hero.color(1.6, 1.5, 1.3, 1, 0.12);
      hero.put(v.hero.x, 0.9, v.hero.z, 0, 0, 0, 0.9, 0.9, 0.9);
      hero.draw(frame);
      const t0 = performance.now();
      if (!fxOff) fx.draw(frame, camera, v, alpha);
      fxMsSum += performance.now() - t0;
    },
  };
}
