/**
 * The empty graveyard behind the title and the end: the world art with nobody in it, under a
 * camera that drifts slowly round the yard. Title and end draw it; it holds no rules. Art owns
 * the lights (`art.draw` sets `frame.lights`).
 */
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { WorldArtParts } from '../art';
import type { GwCtx } from '../game/ctx';
import { applyNightLook, setDawnLook } from '../game/post';
import type { RunView } from '../rules/types';
import { ARENA_RADIUS, YARD_HOME_RADIUS } from '../rules/yard';
import { worldArt } from './world';

/** Radians a second the camera drifts round the yard. */
const DRIFT = 0.025;

export function emptyView(): RunView {
  return {
    hero: {
      x: 0,
      z: 0,
      yaw: 0,
      moving: false,
      hp: 1,
      hpMax: 1,
      guard01: 0,
      hurtT: 99,
      untouchableT: 0,
    },
    enemies: {
      count: 0,
      id: new Uint32Array(0),
      kind: new Uint8Array(0),
      x: new Float32Array(0),
      z: new Float32Array(0),
      yaw: new Float32Array(0),
      hp01: new Float32Array(0),
      states: new Uint8Array(0),
      phase: new Uint8Array(0),
      phaseT: new Float32Array(0),
      hitT: new Float32Array(0),
    },
    ground: [],
    actors: [],
    shards: {
      count: 0,
      x: new Float32Array(0),
      z: new Float32Array(0),
      homing: new Uint8Array(0),
      xp: new Float32Array(0),
    },
    shrines: [],
    telegraphs: [],
    shrineFx: [],
    bossPhase: 0,
    stormT: 0,
    pyreT: 0,
    tier: 0,
    arenaRadius: ARENA_RADIUS,
  };
}

export interface Backdrop {
  /** Call from the scene's `enter`. */
  enter(): void;
  update(dt: number): void;
  render(frame: Frame, camera: Camera, alpha: number): void;
  dispose(): void;
}

/**
 * `yaw0` starts the drift at a different angle (the end looks from elsewhere than the title).
 * `hero` stands the Warden in the middle of the yard (the title: this is who you are).
 * `dawn` shows the yard at first light (the end of a night that was won).
 */
export function createBackdrop(ctx: GwCtx, yaw0 = 0, hero = false, dawn = false): Backdrop {
  let art: WorldArtParts | null = null;
  const view = emptyView();
  const eye = new Float32Array(3);
  const at = new Float32Array([0, 0.5, 0]);
  let time = 0;
  let prev = 0;
  let unResize: (() => void) | null = null;

  const resize = () => {
    const { width, height } = ctx.surface.backbuffer;
    ctx.camera.setPerspective((38 * Math.PI) / 180, width / Math.max(1, height), 0.5, 200);
  };

  return {
    enter() {
      if (!art) {
        // The session's one yard (scenes/world.ts): built behind the first title, then reused.
        art = worldArt(ctx, dawn ? 1 : 0);
        art.showHero = hero;
        art.dawnOverride = dawn ? 1 : 0;
        applyNightLook(ctx);
      }
      unResize = ctx.surface.onResize(resize);
      resize();
    },
    update(dt) {
      prev = time;
      time += dt;
    },
    render(frame, camera, alpha) {
      const t = prev + (time - prev) * alpha;
      const yaw = yaw0 + t * DRIFT;
      // A slow turn round the chapel court.
      const r = YARD_HOME_RADIUS + 2;
      eye[0] = Math.sin(yaw) * r;
      eye[1] = 13 + Math.sin(t * 0.07) * 1.5;
      eye[2] = Math.cos(yaw) * r;
      camera.lookAt(eye, at);
      frame.clear(0.03, 0.035, 0.05);
      if (!art) return;
      art.draw(frame, camera, view, alpha, t);
      setDawnLook(ctx, art.dawn);
    },
    dispose() {
      unResize?.();
      unResize = null;
      // Shared: let go of it, never dispose it.
      art = null;
    },
  };
}
