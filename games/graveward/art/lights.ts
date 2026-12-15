/**
 * The night's light. Art owns the sun, ambient, fog and at most `ART_POINT_LIGHTS` points; fx
 * may push up to `FX_POINT_LIGHTS` more after `art.draw` (16 is the engine's limit).
 *
 * | lights | owner | what                                                          |
 * |--------|-------|---------------------------------------------------------------|
 * | 5      | art   | brazier fires, pale tallow, short radius, flicker             |
 * | 1      | art   | the Warden's light, moon-silver, steady, follows him          |
 * | 2      | art   | grave-light on the nearest Grave Knight / the Bell-Eater, pale |
 * | 2      | spare | unused, held back                                             |
 * | 6      | fx    | skill flashes                                                 |
 *
 * The moon stands over the camera's left shoulder and does the modelling: the faces the player
 * sees are lit, and long soft shadows fall to the right and a little up the screen. The sky
 * fill is low and a little teal, so the yard is dark and the shadows are deep but never
 * black. The fires throw wide amber pools on the ground, the stone and the dead who cross them. Far ground, beyond the wall, goes into the haze. Nothing art lights is
 * saturated except the fires. At dawn (`setDawn`) the fill comes up cold and the fires pale.
 */
import type { PostSettingsPatch } from '@thunderclap-engine/engine/post';
import { Lights, type PointLight } from '@thunderclap-engine/engine/render';
import { FIRE, GLOW, lin, mul, SURFACE } from './palette';

export const ART_POINT_LIGHTS = 10;
export const FX_POINT_LIGHTS = 6;
/** Brazier light radius: a pool wide enough to stand a fight in. */
export const BRAZIER_RADIUS = 10;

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
    density: 0.18,
    top: 0.62,
    bottom: 1.05,
    lightScatter: 0.15,
  },
  godRays: { enabled: false },
  vignette: { intensity: 0.8 },
  grade: { exposure: 1.08, saturation: 0.9, contrast: 1.03 },
};

function point(color: ArrayLike<number>, radius: number): PointLight {
  return { position: new Float32Array(3), color: new Float32Array(color), radius };
}

/** Strengths, shared with `index.ts` (which flickers and pulses them). */
export const BRAZIER_POWER = 6;
/**
 * How far above its fire a brazier's light hangs. At 0.9 m (before wave 13) the light sat just
 * over the bowl: the bowl's stone took more than the stone cap and the ground under it went
 * pale, a white disc by every font. At this height the same power is a warm pool round the foot.
 */
export const BRAZIER_LIGHT_LIFT = 1.7;
export const HERO_LIGHT_POWER = 2.2;
/**
 * The Warden's light reaches only this layer: him and the ground. The dead around him stay in
 * moonlight, so he is always the brightest figure and a crowd at his feet never whites out.
 */
export const HERO_LAYER = 2;
export const GRAVE_LIGHT_POWER = [0.45, 0.6] as const;

const NIGHT_AMBIENT = mul(GLOW.sky, 0.76);
const NIGHT_SUN = mul(GLOW.moon, 1.25);
/**
 * The moon, 38 degrees up over the camera's left shoulder: shadows a quarter longer than the
 * thing that casts them, falling to the right and a little up the screen. Every upright face
 * turned to the camera is lit, its right flank is dark, and no figure stands in its own shadow.
 */
const NIGHT_SUN_DIR = [0.77, -0.62, 0.13] as const;
const DAWN_AMBIENT = mul(GLOW.dawnSky, 1.25);
const DAWN_SUN = mul(GLOW.dawnSun, 1.3);
/** First light comes in low from the east, across the moon's shadows. */
const DAWN_SUN_DIR = [-0.8, -0.42, 0.3] as const;
const NIGHT_FOG = [0.8, 30, 92] as const;
const DAWN_FOG = [1.0, 20, 62] as const;

function mix3(out: Float32Array, a: ArrayLike<number>, b: ArrayLike<number>, t: number): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

/**
 * Move the night toward first light: 0 the night, 1 dawn. Writes in place, no allocation. The
 * moon's light fades out and the dawn's fades in from the other side, so the long shadows swing
 * round; the fill and the haze come up cold and pale.
 */
export function setDawn(lights: Lights, dawn: number): void {
  const t = dawn * dawn * (3 - 2 * dawn);
  mix3(lights.ambient as Float32Array, NIGHT_AMBIENT, DAWN_AMBIENT, t);
  // One sun: the moon sinks to nothing by the half-way mark, then the dawn rises from the east.
  const k = t < 0.5 ? 1 - t * 2 : t * 2 - 1;
  const dir = t < 0.5 ? NIGHT_SUN_DIR : DAWN_SUN_DIR;
  const col = t < 0.5 ? NIGHT_SUN : DAWN_SUN;
  const d = lights.sun.direction as Float32Array;
  const c = lights.sun.color as Float32Array;
  d[0] = dir[0];
  d[1] = dir[1];
  d[2] = dir[2];
  c[0] = col[0] * k;
  c[1] = col[1] * k;
  c[2] = col[2] * k;
  mix3(lights.fog.color as Float32Array, GLOW.fog, GLOW.dawnFog, t);
  lights.fog.density = NIGHT_FOG[0] + (DAWN_FOG[0] - NIGHT_FOG[0]) * t;
  lights.fog.near = NIGHT_FOG[1] + (DAWN_FOG[1] - NIGHT_FOG[1]) * t;
  lights.fog.far = NIGHT_FOG[2] + (DAWN_FOG[2] - NIGHT_FOG[2]) * t;
}

/**
 * Where the Warden's light hangs relative to him. `index.ts` places it; the yard's stone
 * material finds him from it (`yard.ts`, `vs_stone`), so the two must agree.
 */
export const HERO_LIGHT_OFFSET = [-0.7, 2.9, 0.7] as const;

export function createNightLights(brazierCount: number): NightLights {
  const lights = new Lights();
  lights.sun.direction = new Float32Array(3);
  lights.sun.color = new Float32Array(3);
  // 1024 texels over 64 m: the 3x3 filter then spreads an edge over about 20 cm, which is the
  // soft moon shadow the yard wants, at a quarter of the fill cost of 2048.
  lights.sun.shadow = { size: 1024, extent: 32, bias: 0.0016 };
  lights.fog.color = new Float32Array(3);
  // The camera sits 22 m from the hero: the haze starts just behind the play area, so the
  // ground he stands on stays clear and the far fence, trees and crypt step back into it.
  setDawn(lights, 0);
  const braziers: PointLight[] = [];
  for (let i = 0; i < brazierCount; i++)
    braziers.push(point(mul(FIRE.brazierLight, BRAZIER_POWER), BRAZIER_RADIUS));
  const hero = point(mul(GLOW.sword, HERO_LIGHT_POWER), 4.6);
  hero.layers = HERO_LAYER;
  const grave = [
    point(mul(GLOW.graveLight, GRAVE_LIGHT_POWER[0]), 4.5),
    point(mul(GLOW.graveLight, GRAVE_LIGHT_POWER[1]), 6.5),
  ];
  return { lights, braziers, hero, grave };
}
