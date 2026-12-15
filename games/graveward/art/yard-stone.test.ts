import { describe, expect, it } from 'vitest';
import { STONE_LIT_MAX, STONE_WGSL } from './yard';

/**
 * The cut-away through a yew or a tomb shows faces turned away from the eye. The engine's
 * specular on such a face (n·v clamped to 1e-4) under the Warden's light ran past a thousand at
 * 9:24 on seed 4242, and bloom made it a white disc over him. Stone light is capped per pixel.
 */
describe('stone light under the cut-away', () => {
  it('caps what one pixel of stone can give back', () => {
    expect(STONE_LIT_MAX).toBeLessThanOrEqual(4);
    expect(STONE_WGSL).toMatch(/min\(\s*engine_pbr_layers\(/);
    expect(STONE_WGSL).toContain(`vec3f(${STONE_LIT_MAX.toFixed(1)})`);
  });

  it('would blow out without the cap: the engine visibility term on a back face', () => {
    // engine_v_smith_ggx with n·v at its 1e-4 floor and a grazing light, rough 0.6.
    const a2 = 0.6 ** 4;
    const nv = 1e-4;
    const nl = 1e-4;
    const gv = nl * Math.sqrt(nv * nv * (1 - a2) + a2);
    const gl = nv * Math.sqrt(nl * nl * (1 - a2) + a2);
    const vis = 0.5 / (gv + gl + 1e-5);
    expect(vis).toBeGreaterThan(1000 * STONE_LIT_MAX);
  });
});
