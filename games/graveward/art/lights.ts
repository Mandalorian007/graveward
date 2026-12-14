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
import { Lights, type PointLight } from '@thunderclap-engine/engine/render';
import { GLOW, mul } from './palette';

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

function point(color: ArrayLike<number>, radius: number): PointLight {
  return { position: new Float32Array(3), color: new Float32Array(color), radius };
}

export function createNightLights(brazierCount: number): NightLights {
  const lights = new Lights();
  lights.ambient.set(mul(GLOW.sky, 0.32));
  // Moonlight from the north-west, high: long cool shadows toward the camera's right.
  lights.sun.direction = new Float32Array([0.55, -1, 0.38]);
  lights.sun.color = new Float32Array(mul(GLOW.moon, 0.95));
  lights.sun.shadow = { size: 2048, extent: 34, bias: 0.0012 };
  lights.fog.color = new Float32Array(GLOW.fog);
  lights.fog.density = 0.92;
  lights.fog.near = 16;
  lights.fog.far = 62;
  const braziers: PointLight[] = [];
  for (let i = 0; i < brazierCount; i++)
    braziers.push(point(mul(GLOW.brazier, 1.4), BRAZIER_RADIUS));
  const sword = point(mul(GLOW.sword, 0.9), 4.5);
  const witch = [point(mul(GLOW.witch, 1.2), 5), point(mul(GLOW.witch, 1.6), 7)];
  return { lights, braziers, sword, witch };
}
