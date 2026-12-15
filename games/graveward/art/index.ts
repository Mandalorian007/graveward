/**
 * C9: the world art. Owned by the art lane.
 *
 * Builds every mesh, material and light once in `createWorldArt`, then draws the yard, the hero
 * and the dead from the run's view each frame (no per-frame allocation).
 *
 * Lights: `draw` sets `frame.lights` to art's own `Lights` and fills at most
 * `ART_POINT_LIGHTS` points; fx may push up to `FX_POINT_LIGHTS` more after it (see lights.ts).
 * An empty `RunView` (no dead, hero at the centre) still draws the whole yard: the title backdrop.
 */
import { PostStack } from '@thunderclap-engine/engine/post';
import type { Camera, Frame } from '@thunderclap-engine/engine/render';
import type { GwCtx } from '../game/ctx';
import type { ClassId, RunView } from '../rules/types';
import { type Crowd, createCrowd } from './dead';
import { setMarkPress, setMarkView } from './hero-mark';
import { createLamplighter, type Lamplighter } from './lamplighter';
import {
  ART_POINT_LIGHTS,
  BRAZIER_LIGHT_LIFT,
  BRAZIER_POWER,
  createNightLights,
  GRAVE_LIGHT_POWER,
  NIGHT_POST,
  type NightLights,
  setDawn,
} from './lights';
import { createOssuarist, type Ossuarist } from './ossuarist';
import { FIRE, GLOW } from './palette';
import { setGhostPress } from './rig';
import { createWarden, type Warden } from './warden';
import { BRAZIER_FIRE_Y, createYard, FIRE_RANGE, type Yard } from './yard';

export { KIND_HEIGHT, KIND_RADIUS, WARDEN_HEIGHT, WARDEN_RADIUS } from './bodies';
export { ART_POINT_LIGHTS, FX_POINT_LIGHTS, NIGHT_POST } from './lights';

export interface WorldArt {
  /** `alpha` is the loop's interpolation factor; `time` is seconds since the scene began. */
  draw(frame: Frame, camera: Camera, view: RunView, alpha: number, time: number): void;
  dispose(): void;
}

/** The parts, exposed for the dev scene and tests. */
export interface WorldArtParts extends WorldArt {
  readonly yard: Yard;
  readonly crowd: Crowd;
  readonly warden: Warden;
  /**
   * Which class's body the hero is drawn with. The Warden's (the default) is the path the night
   * has always taken; any other class's model is built the first time it is asked for.
   */
  heroClass: ClassId;
  /** The Lamplighter's model, once `heroClass` has asked for it; null before. */
  readonly lamplighter: Lamplighter | null;
  /** The Ossuarist's model, once `heroClass` has asked for it; null before. */
  readonly ossuarist: Ossuarist | null;
  /** A skill has cast: the hero's model makes its cast gesture, if it has one. */
  heroCast(): void;
  readonly night: NightLights;
  /** Whether to draw the Warden (the title backdrop hides him). */
  showHero: boolean;
  /** Dev: hold the dawn at this amount (0..1); below 0 the art decides from the view. */
  dawnOverride: number;
  /** How far the night has turned to first light, 0..1. */
  readonly dawn: number;
  /**
   * Start drawing a new scene with this art (one world art serves the title, every night and
   * the end: building it costs most of a second). Clears the clock and the dawn, which starts
   * at `dawn` (0..1), and sets `showHero` and `dawnOverride` to their defaults.
   */
  reset(dawn?: number): void;
}

const KNIGHT = 3;
const BELL = 4;

export function createWorldArt(ctx: GwCtx): WorldArtParts {
  // The night's post look goes over the shell's stack (idempotent: a patch, not a blend).
  const post = ctx.renderer.post;
  if (post instanceof PostStack) post.set(NIGHT_POST);
  return createWorldArtFor(ctx.renderer);
}

export function createWorldArtFor(renderer: GwCtx['renderer']): WorldArtParts {
  const yard = createYard(renderer);
  const crowd = createCrowd(renderer);
  const warden = createWarden(renderer);
  const night = createNightLights(yard.braziers.length);
  const { lights, braziers, hero: heroLight, grave } = night;
  for (let i = 0; i < braziers.length; i++) {
    const o = yard.braziers[i];
    const p = braziers[i].position as Float32Array;
    p[0] = o.x;
    p[1] = BRAZIER_FIRE_Y + BRAZIER_LIGHT_LIFT;
    p[2] = o.z;
  }
  const brazierCol = braziers.map((b) => b.color as Float32Array);
  const graveCol = grave.map((w) => w.color as Float32Array);
  const heroPos = heroLight.position as Float32Array;
  let lastTime = Number.NaN;
  let dawn = 0;
  let sawBell = false;
  let lamplighter: Lamplighter | null = null;
  let ossuarist: Ossuarist | null = null;

  const art: WorldArtParts = {
    yard,
    crowd,
    warden,
    night,
    heroClass: 'warden',
    get lamplighter() {
      return lamplighter;
    },
    get ossuarist() {
      return ossuarist;
    },
    heroCast() {
      if (art.heroClass === 'lamplighter') lamplighter?.cast();
      else if (art.heroClass === 'ossuarist') ossuarist?.cast();
    },
    showHero: true,
    dawnOverride: -1,
    get dawn() {
      return dawn;
    },
    reset(to = 0) {
      lastTime = Number.NaN;
      dawn = Math.min(1, Math.max(0, to));
      sawBell = false;
      art.showHero = true;
      art.dawnOverride = -1;
    },
    draw(frame, camera, view, _alpha, time) {
      const dt = Number.isNaN(lastTime) ? 1 / 60 : Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      frame.lights = lights;
      lights.points.length = 0;

      // The yard first: it finds the braziers near enough to the Warden to burn this frame.
      // The yard keeps a clearing round the Bell-Eater too, while it is up.
      let bellUp = false;
      if (view.bossPhase > 0) {
        const e = view.enemies;
        for (let i = 0; i < e.count; i++) {
          if (e.kind[i] === BELL && e.phase[i] !== 2) {
            yard.bossAt(e.x[i], e.z[i], true);
            bellUp = true;
            break;
          }
        }
      }
      if (!bellUp) yard.bossAt(0, 0, false);
      yard.occupy(view.enemies, view.hero.x, view.hero.z);
      yard.draw(frame, time, view.hero.x, view.hero.z);

      // Braziers: an uneven flicker, the sum of two sines and a fast jitter. Only the nearest
      // few are lit (the map is far wider than the light budget), fading in as he comes near.
      for (let n = 0; n < yard.litCount; n++) {
        const i = yard.lit[n];
        const s = i * 2.31;
        const f =
          0.78 +
          0.14 * Math.sin(time * 5.3 + s) +
          0.08 * Math.sin(time * 13.7 + s * 1.7) * Math.sin(time * 3.1 + s);
        const c = brazierCol[i];
        // The fires pale as the day comes.
        const near = Math.min(1, (FIRE_RANGE - yard.litDist[n]) / 8);
        const fk = BRAZIER_POWER * f * (1 - 0.7 * dawn) * near;
        c[0] = FIRE.brazierLight[0] * fk;
        c[1] = FIRE.brazierLight[1] * fk;
        c[2] = FIRE.brazierLight[2] * fk;
        if (lights.points.length < ART_POINT_LIGHTS) lights.points.push(braziers[i]);
      }

      const hero = view.hero;
      setMarkView(camera.projection);
      // The press round him, as the crowd last drew it: the mark grows heavier in it.
      setMarkPress(crowd.pocket);
      setGhostPress(crowd.deep);
      if (art.showHero && art.heroClass === 'lamplighter') {
        lamplighter ??= createLamplighter(renderer);
        lamplighter.draw(frame, hero, dt);
        // The ground finds the hero by this light (see `yard.ts`), so it stays where it is for
        // every class. Her own light is the lantern, pushed after it.
        heroPos[0] = hero.x - 0.7;
        heroPos[1] = 2.9;
        heroPos[2] = hero.z + 0.7;
        lights.points.push(heroLight);
        lights.points.push(lamplighter.lamp);
      } else if (art.showHero && art.heroClass === 'ossuarist') {
        ossuarist ??= createOssuarist(renderer);
        ossuarist.draw(frame, hero, dt);
        heroPos[0] = hero.x - 0.7;
        heroPos[1] = 2.9;
        heroPos[2] = hero.z + 0.7;
        lights.points.push(heroLight);
      } else if (art.showHero) {
        warden.draw(frame, hero, dt);
        // His light hangs over him, a little toward the camera, so it falls on the side the
        // player sees and pools on the ground at his feet. It never flickers.
        heroPos[0] = hero.x - 0.7;
        heroPos[1] = 2.9;
        heroPos[2] = hero.z + 0.7;
        lights.points.push(heroLight);
      }

      const e = view.enemies;
      crowd.draw(frame, e, hero.x, hero.z, dt, time, view.bossPhase);

      // Grave-light: the Bell-Eater, and the Grave Knight nearest the Warden.
      let bell = -1;
      let knight = -1;
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < e.count; i++) {
        if (e.phase[i] === 2) continue;
        const k = e.kind[i];
        if (k === BELL) bell = i;
        else if (k === KNIGHT) {
          const d = (e.x[i] - hero.x) ** 2 + (e.z[i] - hero.z) ** 2;
          if (d < best) {
            best = d;
            knight = i;
          }
        }
      }
      // First light: when the Bell-Eater has risen and is gone, or the night is already won
      // and the Warden has stayed (`tier`). While it stands, the sky only begins to grey.
      if (bell >= 0) sawBell = true;
      const want =
        art.dawnOverride >= 0
          ? art.dawnOverride
          : view.tier >= 1 || (sawBell && bell < 0)
            ? 1
            : view.bossPhase >= 1
              ? 0.12
              : 0;
      if (view.bossPhase < 1 && view.tier < 1) sawBell = false;
      dawn += (want - dawn) * Math.min(1, dt * 0.5);
      if (Math.abs(want - dawn) < 0.002) dawn = want;
      setDawn(lights, dawn);

      // A great one climbing out flares its grave-light, so the eye goes to the rise.
      const rising = crowd.rising;
      const pulse = 0.8 + 0.2 * Math.sin(time * 2.4);
      if (knight >= 0) {
        const p = grave[0].position as Float32Array;
        p[0] = e.x[knight];
        p[1] = 2.6;
        p[2] = e.z[knight];
        const c = graveCol[0];
        const gk = GRAVE_LIGHT_POWER[0] * pulse * (1 + 3 * rising[0]);
        c[0] = GLOW.graveLight[0] * gk;
        c[1] = GLOW.graveLight[1] * gk;
        c[2] = GLOW.graveLight[2] * gk;
        lights.points.push(grave[0]);
      }
      if (bell >= 0) {
        const p = grave[1].position as Float32Array;
        p[0] = e.x[bell];
        // Low and a little to the camera's side of it, so the light is on the face the player
        // sees and throws the thing's shape up out of the dark.
        p[0] = e.x[bell] - 1.2;
        p[1] = 3.0;
        p[2] = e.z[bell] + 1.2;
        const c = graveCol[1];
        // Enraged, its light beats faster and harder.
        const beat = 0.8 + 0.2 * Math.sin(time * (2.4 + 5 * crowd.rage));
        const gk = GRAVE_LIGHT_POWER[1] * beat * (1 + 7 * rising[1] + 1.4 * crowd.rage);
        c[0] = GLOW.graveLight[0] * gk;
        c[1] = GLOW.graveLight[1] * gk;
        c[2] = GLOW.graveLight[2] * gk;
        lights.points.push(grave[1]);
      }
    },
    dispose() {
      yard.dispose();
      crowd.dispose();
      warden.dispose();
      lamplighter?.dispose();
      ossuarist?.dispose();
    },
  };
  return art;
}
