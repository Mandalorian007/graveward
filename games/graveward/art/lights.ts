/**
 * The night's light. Art owns the sun, ambient, fog and at most `ART_POINT_LIGHTS` points; fx
 * may push up to `FX_POINT_LIGHTS` more after `art.draw` (16 is the engine's limit).
 *
 * | lights | owner | what                                                          |
 * |--------|-------|---------------------------------------------------------------|
 * | 5      | art   | brazier fires, deep red-orange, short radius, flicker         |
 * | 1      | art   | the Warden's light, moon-silver, steady, follows him          |
 * | 2      | art   | grave-light on the nearest Grave Knight / the Bell-Eater, pale |
 * | 2      | spare | unused, held back                                             |
 * | 6      | fx    | skill flashes                                                 |
 *
 * The moon and the sky fill do most of the work: the yard is lit like a clear night under a
 * full moon, so the ground is a mid grey and a dark body stands off it. Nothing art lights is
 * saturated except the fires.
 */
import type { PostSettingsPatch } from '@thunderclap-engine/engine/post';
import { Lights, type PointLight } from '@thunderclap-engine/engine/render';
import { FIRE, GLOW, lin, mul, SURFACE } from './palette';

export const ART_POINT_LIGHTS = 10;
export const FX_POINT_LIGHTS = 6;
/** Brazier light radius: short, so the fire lights its stand and its neighbours, not a pool. */
export const BRAZIER_RADIUS = 4.2;

export interface NightLights {
  readonly lights: Lights;
  readonly braziers: PointLight[];
  /** The steady pale light the Warden carries. */
  readonly hero: PointLight;
  /** Grave-light: [nearest Grave Knight, Bell-Eater]. */
  readonly grave: PointLight[];
}

/**
 * The night's post look, laid over the shell's stack by `createWorldArt`. The engine's
 * cinematic preset brings a strong floor mist and god rays from the top centre: the rays are
 * off (they drew a moon-disc over the crypt) and the mist is a thin cold band at the bottom
 * that the fires barely light.
 */
export const NIGHT_POST: PostSettingsPatch = {
  mist: {
    enabled: true,
    color: mul(lin(SURFACE.mist), 0.6),
    density: 0.22,
    top: 0.62,
    bottom: 1.05,
    lightScatter: 0.15,
  },
  godRays: { enabled: false },
  grade: { exposure: 1.1, saturation: 0.9, contrast: 1.08 },
};

function point(color: ArrayLike<number>, radius: number): PointLight {
  return { position: new Float32Array(3), color: new Float32Array(color), radius };
}

/** Strengths, shared with `index.ts` (which flickers and pulses them). */
export const BRAZIER_POWER = 1.5;
export const HERO_LIGHT_POWER = 2.2;
/**
 * The Warden's light reaches only this layer: him and the ground. The dead around him stay in
 * moonlight, so he is always the brightest figure and a crowd at his feet never whites out.
 */
export const HERO_LAYER = 2;
export const GRAVE_LIGHT_POWER = [0.45, 0.6] as const;

export function createNightLights(brazierCount: number): NightLights {
  const lights = new Lights();
  lights.ambient.set(mul(GLOW.sky, 1.3));
  // Moonlight from the north-west, high: long cool shadows toward the camera's right.
  lights.sun.direction = new Float32Array([0.55, -1, 0.38]);
  lights.sun.color = new Float32Array(mul(GLOW.moon, 0.95));
  lights.sun.shadow = { size: 2048, extent: 34, bias: 0.0012 };
  lights.fog.color = new Float32Array(GLOW.fog);
  lights.fog.density = 0.75;
  // The camera sits 22 m from the hero: the fog starts behind the play area, so the yard the
  // player stands in stays clear and only the far fence and trees go into the haze.
  lights.fog.near = 30;
  lights.fog.far = 85;
  const braziers: PointLight[] = [];
  for (let i = 0; i < brazierCount; i++)
    braziers.push(point(mul(FIRE.brazier, BRAZIER_POWER), BRAZIER_RADIUS));
  const hero = point(mul(GLOW.sword, HERO_LIGHT_POWER), 4.6);
  hero.layers = HERO_LAYER;
  const grave = [
    point(mul(GLOW.graveLight, GRAVE_LIGHT_POWER[0]), 4.5),
    point(mul(GLOW.graveLight, GRAVE_LIGHT_POWER[1]), 6.5),
  ];
  return { lights, braziers, hero, grave };
}
