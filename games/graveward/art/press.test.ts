import type { Material } from '@thunderclap-engine/engine/render';
import { describe, expect, it } from 'vitest';
import { POCKET_DEEP_MAX, POCKET_MAX, POCKET_R, POCKET_STRIKER_MAX, pocketThin } from './dead-rig';
import { GHOST_PRESS, ghostPresser, setGhostPress } from './rig';
import { GROUND_KNEE, GROUND_LIT_MAX, GROUND_WGSL, groundShoulder } from './yard-ground';

// Wave 13: at 8:30 and later, with 300 to 380 dead on him, the hero was a ring and what killed
// him could not be seen. The pocket opens wider in a deep press, the dead striking him stay
// almost whole, and his outline darkens.
describe('the deep press', () => {
  const pitch = (52 * Math.PI) / 180;
  const back = (22 * Math.cos(pitch)) / Math.SQRT2;
  const eye = [3 - back, 22 * Math.sin(pitch), 5 + back] as const;
  const at = (toward: number, side: number, y: number) =>
    [3 - (toward - side) / Math.SQRT2, y, 5 + (toward + side) / Math.SQRT2] as const;

  it('opens the pocket wider and deeper, never wholly', () => {
    const p = at(1, 0, 1.2);
    expect(pocketThin(p, 3, 5, eye, 1)).toBeGreaterThan(pocketThin(p, 3, 5, eye, 0));
    expect(pocketThin(p, 3, 5, eye, 1)).toBeLessThanOrEqual(POCKET_DEEP_MAX);
    expect(POCKET_DEEP_MAX).toBeLessThan(1);
    expect(POCKET_DEEP_MAX).toBeGreaterThan(POCKET_MAX);
    // Beside him, just out of the shallow pocket, the deep one reaches.
    const side = at(0.6, POCKET_R + 0.25, 1);
    expect(pocketThin(side, 3, 5, eye, 1)).toBeGreaterThan(pocketThin(side, 3, 5, eye, 0));
  });

  it('keeps the dead that are striking him almost whole', () => {
    const p = at(1, 0, 1.2);
    expect(pocketThin(p, 3, 5, eye, 1, true)).toBeLessThanOrEqual(POCKET_STRIKER_MAX);
    expect(POCKET_STRIKER_MAX).toBeLessThanOrEqual(0.3);
  });

  it('darkens his outline with the press, at most to whole, and sends only on change', () => {
    const rows: number[] = [];
    const mat = {
      setUniforms(d: Float32Array, off: number) {
        expect(off).toBe(80);
        rows.push(d[3]!);
      },
    } as unknown as Material;
    const g = ghostPresser({ ghost: 0.6, hero: true } as never, mat);
    setGhostPress(0);
    g.update();
    expect(rows).toEqual([]);
    setGhostPress(0.5);
    g.update();
    g.update();
    expect(rows.length).toBe(1);
    expect(rows[0]).toBeCloseTo(0.6 * (1 + GHOST_PRESS * 0.5), 5);
    setGhostPress(1);
    g.update();
    expect(rows[1]).toBe(1);
    setGhostPress(0);
    g.update();
    expect(rows[2]).toBeCloseTo(0.6, 5);
  });
});

describe('the ground under a brazier', () => {
  it('is lit as before below the knee and never past the cap', () => {
    const knee = GROUND_LIT_MAX * GROUND_KNEE;
    expect(groundShoulder(knee * 0.5)).toBe(knee * 0.5);
    for (const m of [knee, 0.5, 1, 3, 40]) {
      expect(groundShoulder(m)).toBeLessThanOrEqual(GROUND_LIT_MAX);
      expect(groundShoulder(m)).toBeLessThanOrEqual(m);
    }
    expect(groundShoulder(3)).toBeGreaterThan(groundShoulder(1));
    expect(GROUND_WGSL).toContain('engine_pbr_layers');
    expect(GROUND_WGSL).toContain((GROUND_LIT_MAX * GROUND_KNEE).toFixed(3));
  });
});
