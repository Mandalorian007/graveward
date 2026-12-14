/**
 * Art dev scene (`?scene=art`, dev only): the yard with a fake horde, an orbit camera and an fps
 * readout. Owned by the art lane.
 *
 * Keys: 1 horde (300 dead), 2 empty yard (the title backdrop), 3 one kind at a time (K cycles),
 * G game camera / orbit camera, arrows orbit and zoom, H the Warden walks or stands,
 * [ and ] fewer or more dead, P pause.
 * URL: `&mode=horde|empty|kind`, `&kind=0..4`, `&cam=game|orbit`, `&count=N`, `&yaw=deg`.
 * `window.__gwArt` exposes the fps and draw stats for the screenshot script.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { createWorldArt } from '../../art';
import { createHorde } from '../../art/horde';
import { YARD_LAYER } from '../../art/yard';
import type { GwCtx } from '../../game/ctx';
import { ENEMY_KINDS } from '../../rules/types';

type Mode = 'horde' | 'empty' | 'kind';

interface ArtStats {
  fps: number;
  frameMs: number;
  /** CPU time of `art.draw` per frame, averaged over the window (ms). */
  drawMs: number;
  drawCalls: number;
  triangles: number;
  dead: number;
  mode: Mode;
  kind: string;
  frames: number;
}

declare global {
  interface Window {
    __gwArt?: ArtStats;
  }
}

const CAM_DIST = 22;
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;
const MODES: readonly Mode[] = ['horde', 'empty', 'kind'];

export default function artScene(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const art = createWorldArt(ctx);
  const horde = createHorde(1500, 7);
  // ?layers= takes a YARD_LAYER bitmask (ground 1, stone 2, iron 4, fire 8, mist 16).
  if (q.has('layers')) art.yard.layers = Number(q.get('layers')) & YARD_LAYER.all;
  if (q.get('mist') === '0') art.yard.layers &= ~YARD_LAYER.mist;
  // ?at=x,z stands the Warden still at a spot, to look at the wall, the gate or the crypt.
  if (q.has('at')) {
    const [ax, az] = (q.get('at') ?? '').split(',').map(Number);
    horde.heroWalks = false;
    horde.view.hero.x = ax || 0;
    horde.view.hero.z = az || 0;
  }
  let mode: Mode = MODES.find((m) => m === q.get('mode')) ?? 'horde';
  let kind = Number(q.get('kind') ?? 0) % ENEMY_KINDS.length;
  let gameCam = q.get('cam') !== 'orbit';
  let count = Number(q.get('count') ?? 300);
  let orbitYaw = (Number(q.get('yaw') ?? 45) * Math.PI) / 180;
  let orbitPitch = CAM_PITCH;
  let orbitDist = 30;
  let paused = false;
  let time = 0;
  const eye = new Float32Array(3);
  const at = new Float32Array(3);
  const keys = new Set<string>();

  const stats: ArtStats = {
    fps: 0,
    frameMs: 0,
    drawMs: 0,
    drawCalls: 0,
    triangles: 0,
    dead: 0,
    mode,
    kind: ENEMY_KINDS[kind],
    frames: 0,
  };
  window.__gwArt = stats;

  const hud = document.createElement('div');
  hud.style.cssText =
    'position:fixed;left:8px;top:8px;z-index:50;font:12px/1.4 ui-monospace,monospace;' +
    'color:#c8c4b8;background:rgba(0,0,0,0.55);padding:6px 8px;pointer-events:none;' +
    'white-space:pre';

  const apply = () => {
    horde.view.enemies.count = 0;
    if (mode === 'empty') {
      horde.target = 0;
      art.showHero = false;
    } else if (mode === 'kind') {
      horde.target = kind === 4 ? 1 : kind === 3 ? 12 : 40;
      horde.kinds = 1 << kind;
      art.showHero = true;
    } else {
      horde.target = count;
      horde.kinds = 0b11111;
      art.showHero = true;
    }
    stats.mode = mode;
    stats.kind = ENEMY_KINDS[kind];
    // Warm the crowd up so a screenshot is never of an empty field.
    if (mode !== 'empty') for (let i = 0; i < 400; i++) horde.step(1 / 30);
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.type === 'keyup') {
      keys.delete(ev.key);
      return;
    }
    keys.add(ev.key);
    switch (ev.key) {
      case '1':
        mode = 'horde';
        apply();
        break;
      case '2':
        mode = 'empty';
        apply();
        break;
      case '3':
        mode = 'kind';
        apply();
        break;
      case 'k':
        kind = (kind + 1) % ENEMY_KINDS.length;
        if (mode === 'kind') apply();
        break;
      case 'g':
        gameCam = !gameCam;
        break;
      case 'h':
        horde.heroWalks = !horde.heroWalks;
        break;
      case 'p':
        paused = !paused;
        break;
      case '[':
        count = Math.max(0, count - 50);
        if (mode === 'horde') horde.target = count;
        break;
      case ']':
        count = Math.min(1400, count + 50);
        if (mode === 'horde') horde.target = count;
        break;
    }
  };

  const resize = () => {
    const { width, height } = ctx.surface.backbuffer;
    ctx.camera.setPerspective((40 * Math.PI) / 180, width / Math.max(1, height), 0.5, 160);
  };

  let acc = 0;
  let frames = 0;
  let lastNow = 0;
  let drawAcc = 0;
  const readStats = () => {
    stats.drawCalls = ctx.renderer.stats.drawCalls;
    stats.triangles = ctx.renderer.stats.triangles;
  };

  return {
    name: 'dev-art',
    enter() {
      ctx.surface.onResize(resize);
      resize();
      document.body.appendChild(hud);
      addEventListener('keydown', onKey);
      addEventListener('keyup', onKey);
      apply();
    },
    exit() {
      removeEventListener('keydown', onKey);
      removeEventListener('keyup', onKey);
      hud.remove();
      art.dispose();
      delete window.__gwArt;
    },
    update(dt) {
      if (!paused) {
        time += dt;
        horde.step(dt);
      }
      if (keys.has('ArrowLeft')) orbitYaw -= dt * 1.2;
      if (keys.has('ArrowRight')) orbitYaw += dt * 1.2;
      if (keys.has('ArrowUp')) orbitDist = Math.max(6, orbitDist - dt * 14);
      if (keys.has('ArrowDown')) orbitDist = Math.min(70, orbitDist + dt * 14);
      if (keys.has('w')) orbitPitch = Math.min(1.45, orbitPitch + dt);
      if (keys.has('s')) orbitPitch = Math.max(0.08, orbitPitch - dt);
    },
    render(frame, camera, alpha) {
      const now = performance.now();
      frame.clear(0.012, 0.014, 0.02);
      const h = horde.view.hero;
      if (gameCam) {
        at[0] = h.x;
        at[1] = 0;
        at[2] = h.z;
        const flat = CAM_DIST * Math.cos(CAM_PITCH);
        eye[0] = h.x - flat * Math.sin(CAM_YAW);
        eye[1] = CAM_DIST * Math.sin(CAM_PITCH);
        eye[2] = h.z + flat * Math.cos(CAM_YAW);
      } else {
        at[0] = 0;
        at[1] = 1;
        at[2] = 0;
        const flat = orbitDist * Math.cos(orbitPitch);
        eye[0] = -flat * Math.sin(orbitYaw);
        eye[1] = orbitDist * Math.sin(orbitPitch);
        eye[2] = flat * Math.cos(orbitYaw);
      }
      camera.lookAt(eye, at);
      const t0 = performance.now();
      art.draw(frame, camera, horde.view, alpha, time);
      drawAcc += performance.now() - t0;
      // fps over half-second windows, from the real frame interval.
      frames++;
      stats.frames++;
      if (lastNow > 0) acc += now - lastNow;
      lastNow = now;
      if (acc >= 500) {
        stats.fps = Math.round((frames * 1000) / acc);
        stats.frameMs = acc / frames;
        stats.drawMs = drawAcc / frames;
        stats.dead = art.crowd.drawn;
        // The renderer fills its stats at the end of the frame: read them once it has.
        setTimeout(readStats, 0);
        hud.textContent =
          `${stats.fps} fps  ${stats.frameMs.toFixed(1)} ms  art ${stats.drawMs.toFixed(2)} ms\n` +
          `${stats.dead} dead  ${stats.drawCalls} draws  ${(stats.triangles / 1000).toFixed(0)}k tris\n` +
          `${mode}${mode === 'kind' ? ` (${ENEMY_KINDS[kind]})` : ''}  ${gameCam ? 'game cam' : 'orbit'}\n` +
          '1 horde  2 empty  3 kind  k next  g cam  h walk  [ ] count';
        acc = 0;
        drawAcc = 0;
        frames = 0;
      }
    },
  };
}
