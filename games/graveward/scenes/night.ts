/**
 * The night (M0 wiring, PM). Owned by the shell lane from wave 1. It only feeds input, steps the
 * run, and hands the run's view, HUD and events to art, fx, hud and sound; it holds no rules.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { Lights } from '@thunderclap-engine/engine/render';
import { createWorldArt } from '../art';
import { createSound } from '../audio';
import { createFx } from '../fx';
import type { GwCtx } from '../game/ctx';
import { createRun } from '../rules/run';
import type { RunEvent, RunInput } from '../rules/types';
import { createHud, openChoice } from '../ui';

/** Isometric camera: 45 degrees round, looking down ~50 degrees, this far from the hero. */
const CAM_DIST = 22;
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;

export function createNightScene(
  ctx: GwCtx,
  opts: { seed: string | number },
): Scene<unknown, Frame, Camera> {
  const run = createRun({ seed: opts.seed, classId: 'warden' });
  const art = createWorldArt(ctx);
  const fx = createFx(ctx);
  const hud = createHud(ctx);
  const sound = createSound(ctx);
  const lights = new Lights();
  lights.ambient.set([0.05, 0.06, 0.09]);
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const events: RunEvent[] = [];
  const eye = new Float32Array(3);
  const at = new Float32Array(3);
  let time = 0;
  let choosing = false;
  let closeChoice: (() => void) | null = null;

  const resize = () => {
    const { width, height } = ctx.surface.backbuffer;
    ctx.camera.setPerspective((40 * Math.PI) / 180, width / Math.max(1, height), 0.5, 160);
  };

  const showPending = () => {
    const p = run.pending;
    if (!p || choosing) return;
    choosing = true;
    closeChoice = openChoice(ctx, p, (choice) => {
      run.choose(choice);
      choosing = false;
      closeChoice?.();
      closeChoice = null;
      showPending();
    });
  };

  return {
    name: 'night',
    enter() {
      ctx.surface.onResize(resize);
      resize();
      hud.show();
      sound.setMood('night');
    },
    exit() {
      closeChoice?.();
      art.dispose();
      fx.dispose();
      hud.dispose();
      sound.dispose();
    },
    update(dt) {
      if (run.pending) {
        showPending();
        return;
      }
      const i = ctx.input;
      // Screen-relative stick to world XZ for the 45-degree camera.
      const sx = i.axis('left', 'right');
      const sy = i.axis('up', 'down');
      const c = Math.cos(CAM_YAW);
      const s = Math.sin(CAM_YAW);
      // Camera right is (c, s), camera forward is (s, -c); screen up is sy = -1.
      input.moveX = sx * c - sy * s;
      input.moveZ = sx * s + sy * c;
      run.step(input, dt);
      time += dt;
      const n = run.drainEvents(events);
      fx.onEvents(events, n);
      hud.onEvents(events, n, ctx.camera);
      sound.onEvents(events, n);
      fx.update(dt);
      const h = run.view.hero;
      sound.setIntensity(run.hud().time / run.hud().dawnAt, h.hp / h.hpMax);
    },
    render(frame, camera, alpha) {
      frame.clear(0.03, 0.035, 0.05);
      frame.lights = lights;
      const h = run.view.hero;
      at[0] = h.x;
      at[1] = 0;
      at[2] = h.z;
      const flat = CAM_DIST * Math.cos(CAM_PITCH);
      eye[0] = h.x - flat * Math.sin(CAM_YAW);
      eye[1] = CAM_DIST * Math.sin(CAM_PITCH);
      eye[2] = h.z + flat * Math.cos(CAM_YAW);
      camera.lookAt(eye, at);
      art.draw(frame, camera, run.view, alpha, time);
      fx.draw(frame, camera, run.view, alpha);
      hud.update(run.hud(), camera);
    },
  };
}
