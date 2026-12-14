/**
 * The night's light. Art owns the sun, ambient, fog and at most `ART_POINT_LIGHTS` points; fx
 * may push up to `FX_POINT_LIGHTS` more after `art.draw` (16 is the engine's limit).
 *
 * | lights | owner | what                                                          |
 * |--------|-------|---------------------------------------------------------------|
 * | 5      | art   | brazier fires, deep red-orange, short radius, flicker         |
 * | 1      | art   | the Warden's sword, moon-silver, follows the blade            |
 * | 2      | art   | witchfire on the nearest Grave Knight / the Bell-Eater, violet |
 * | 2      | spare | unused, held back                                             |
 * | 6      | fx    | skill flashes                                                 |
 */
import type { PostSettingsPatch } from '@thunderclap-engine/engine/post';
import { Lights, type PointLight } from '@thunderclap-engine/engine/render';
import { GLOW, lin, mul, SURFACE } from './palette';

export const ART_POINT_LIGHTS = 10;
export const FX_POINT_LIGHTS = 6;
/** Brazier light radius: short, so the fire lights its stand and its neighbours, not a pool. */
export const BRAZIER_RADIUS = 4.2;

export interface NightLights {
  readonly lights: Lights;
  readonly braziers: PointLight[];
  readonly sword: PointLight;
  readonly witch: PointLight[];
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
  grade: { exposure: 1.1, saturation: 0.95, contrast: 1.08 },
};

function point(color: ArrayLike<number>, radius: number): PointLight {
  return { position: new Float32Array(3), color: new Float32Array(color), radius };
}

export function createNightLights(brazierCount: number): NightLights {
  const lights = new Lights();
  lights.ambient.set(mul(GLOW.sky, 0.85));
  // Moonlight from the north-west, high: long cool shadows toward the camera's right.
  lights.sun.direction = new Float32Array([0.55, -1, 0.38]);
  lights.sun.color = new Float32Array(mul(GLOW.moon, 1.7));
  lights.sun.shadow = { size: 2048, extent: 34, bias: 0.0012 };
  lights.fog.color = new Float32Array(GLOW.fog);
  lights.fog.density = 0.75;
  // The camera sits 22 m from the hero: the fog starts behind the play area, so the yard the
  // player stands in stays clear and only the far fence and trees go into the haze.
  lights.fog.near = 30;
  lights.fog.far = 85;
  const braziers: PointLight[] = [];
  for (let i = 0; i < brazierCount; i++)
    braziers.push(point(mul(GLOW.brazier, 1.4), BRAZIER_RADIUS));
  const sword = point(mul(GLOW.sword, 0.9), 4.5);
  const witch = [point(mul(GLOW.witch, 1.2), 5), point(mul(GLOW.witch, 1.6), 7)];
  return { lights, braziers, sword, witch };
}
