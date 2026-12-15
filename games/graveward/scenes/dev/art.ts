/**
 * Art dev scene (`?scene=art`, dev only): the yard with a fake horde, an orbit camera and an fps
 * readout. Owned by the art lane.
 *
 * Keys: 1 horde (300 dead), 2 empty yard (the title backdrop), 3 one kind at a time (K cycles),
 * G game camera / orbit camera, arrows orbit and zoom, H the Warden walks or stands,
 * [ and ] fewer or more dead, P pause.
 * URL: `&mode=horde|empty|kind|sim`, `&kind=0..4`, `&cam=game|orbit`, `&count=N`, `&yaw=deg`,
 * `&dist=metres` (camera distance), `&pause=1`.
 *
 * `mode=sim` draws the real night: `&seed=1&t=300` steps the rules with the bot to `t` seconds
 * before the first frame, then plays on. `&god=1` keeps the Warden alive (so the boss at 610 s
 * can always be reached), `&rage=1` drops the Bell-Eater below half life, `&shroud=1` holds the
 * Grave Shroud's ward up, `&win=1` kills the Bell-Eater (dawn).
 * `window.__gwArt` exposes the fps and draw stats for the screenshot script.
 */
import type { Scene } from '@thunderclap-engine/engine/core';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import { createWorldArt } from '../../art';
import { createHorde } from '../../art/horde';
import { YARD_LAYER } from '../../art/yard';
import type { GwCtx } from '../../game/ctx';
import { botChoice, botInput } from '../../rules/bot';
import { createSim } from '../../rules/run';
import type { RunInput, RunView } from '../../rules/types';
import { ENEMY_KINDS } from '../../rules/types';

type Mode = 'horde' | 'empty' | 'kind' | 'sim';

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
  /** Sim mode: seconds into the night, and whether the run has ended. */
  simTime: number;
  simEnded: boolean;
  bossPhase: number;
  /** The crowd's dev levers (`pocketOn`, `keyed`) and the hero drawn, for the pocket measure. */
  crowd?: { pocketOn: boolean; keyed: boolean; readonly pocket: number };
  hero?: { readonly x: number; readonly z: number };
}

declare global {
  interface Window {
    __gwArt?: ArtStats;
  }
}

const CAM_DIST = 22;
const BELL = 4;

/** The real night, stepped by the bot (dev only). */
function createNight(q: URLSearchParams) {
  const sim = createSim({ seed: q.get('seed') ?? '1', classId: 'warden' });
  const { run, w } = sim;
  const god = q.get('god') === '1';
  const rage = q.get('rage') === '1';
  const shroud = q.get('shroud') === '1';
  const win = q.get('win') === '1';
  const input: RunInput = { moveX: 0, moveZ: 0 };
  const night = {
    view: run.view as RunView,
    get time() {
      return w.time;
    },
    get ended() {
      return run.pending?.kind === 'ended';
    },
    step(dt: number): void {
      for (let n = 0; n < 4 && run.pending; n++) {
        const c = botChoice(run);
        if (!c) return;
        // Stay past dawn, so the yard can be seen in the cold light.
        run.choose(c.kind === 'leave' && run.pending.kind === 'dawn' ? { kind: 'stay' } : c);
      }
      if (god) w.hero.hp = Math.max(w.hero.hp, w.hero.hpMax * 0.6);
      if (shroud) w.hero.shroudT = 1.5;
      if (rage || win) {
        const e = w.en;
        for (let i = 0; i < e.view.count; i++) {
          if (e.view.kind[i] !== BELL || e.view.phase[i] !== 1) continue;
          const cap = e.hpMax[i]! * (win ? 0.001 : 0.45);
          if (e.hp[i]! > cap) e.hp[i] = cap;
        }
      }
      botInput(run, input);
      run.step(input, dt);
    },
  };
  const until = Number(q.get('t') ?? 60);
  for (let n = 0; n < 200000 && w.time < until && !night.ended; n++) night.step(1 / 30);
  return night;
}
const CAM_PITCH = (52 * Math.PI) / 180;
const CAM_YAW = Math.PI / 4;
const MODES: readonly Mode[] = ['horde', 'empty', 'kind', 'sim'];

export default function artScene(ctx: GwCtx): Scene<unknown, Frame, Camera> {
  const q = new URLSearchParams(location.search);
  const art = createWorldArt(ctx);
  const horde = createHorde(1500, 7);
  const night = q.get('mode') === 'sim' ? createNight(q) : null;
  const camDist = Number(q.get('dist') ?? CAM_DIST) || CAM_DIST;
  /** What is drawn: the real night's view in sim mode, the fake horde's otherwise. */
  const view = (): RunView => (mode === 'sim' && night ? night.view : horde.view);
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
  let paused = q.get('pause') === '1';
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
    simTime: 0,
    simEnded: false,
    bossPhase: 0,
    crowd: art.crowd,
    get hero() {
      return view().hero;
    },
  };
  window.__gwArt = stats;

  const hud = document.createElement('div');
  hud.style.cssText =
    'position:fixed;left:8px;top:8px;z-index:50;font:12px/1.4 ui-monospace,monospace;' +
    'color:#c8c4b8;background:rgba(0,0,0,0.55);padding:6px 8px;pointer-events:none;' +
    'white-space:pre';

  const apply = () => {
    const dawn = q.get('dawn');
    art.dawnOverride = dawn === null ? -1 : Number(dawn);
    if (q.get('rage') === '1') horde.view.bossPhase = 2;
    if (mode === 'sim') {
      art.showHero = true;
      stats.mode = mode;
      return;
    }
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
        if (mode === 'sim' && night) {
          if (!night.ended) night.step(dt);
        } else horde.step(dt);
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
      const v = view();
      const h = v.hero;
      if (gameCam) {
        at[0] = h.x;
        at[1] = 0;
        at[2] = h.z;
        const flat = camDist * Math.cos(CAM_PITCH);
        eye[0] = h.x - flat * Math.sin(CAM_YAW);
        eye[1] = camDist * Math.sin(CAM_PITCH);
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
      art.draw(frame, camera, v, alpha, time);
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
        stats.simTime = night ? night.time : 0;
        stats.simEnded = night ? night.ended : false;
        stats.bossPhase = v.bossPhase;
        // The renderer fills its stats at the end of the frame: read them once it has.
        setTimeout(readStats, 0);
        hud.textContent =
          `${stats.fps} fps  ${stats.frameMs.toFixed(1)} ms  art ${stats.drawMs.toFixed(2)} ms\n` +
          `${stats.dead} dead  ${stats.drawCalls} draws  ${(stats.triangles / 1000).toFixed(0)}k tris\n` +
          `${mode}${mode === 'kind' ? ` (${ENEMY_KINDS[kind]})` : ''}  ${gameCam ? 'game cam' : 'orbit'}` +
          `${mode === 'sim' ? `  night ${stats.simTime.toFixed(0)} s${stats.simEnded ? ' (ended)' : ''}` : ''}\n` +
          '1 horde  2 empty  3 kind  k next  g cam  h walk  [ ] count';
        acc = 0;
        drawAcc = 0;
        frames = 0;
      }
    },
  };
}
