/**
 * The ground speaks two ways, and the shapes and colours must tell them apart (wave-8 critic,
 * problem 5; w11 critic, problem 3): the hero's own rings are broken, faint and pale (dashed),
 * and danger is whole and filling, in the one warning colour (a solid rim, and a hatched fill
 * that closes in from the rim). These pin both, in the shader's CPU mirror and in what fx
 * actually draws for every enemy warning.
 */
import { ParticleSystem } from '@thunderclap-engine/engine/fx';
import { Lights, Renderer } from '@thunderclap-engine/engine/render';
import { createFakeDevice, fakeRendererGpu } from '@thunderclap-engine/engine/testing';
import { describe, expect, it } from 'vitest';
import type { RunView, Telegraph } from '../rules/types';
import { createBasis } from './batch';
import { createFakeRun } from './fake-view';
import {
  GLOW_WGSL,
  HATCH_NARROW,
  HATCH_SMALL_BOOST,
  HATCH_WIDE,
  hatchBoost,
  ringDashes,
  ringStyleDashes,
  SECTOR_BOX_PAD,
  SHAPE_LANE,
  SHAPE_RING,
  SHAPE_SECTOR,
  SHAPE_SECTOR_BOX,
  SHAPE_STAR,
  sectorBoxSide,
  WARN_FILL,
  WARN_HATCH,
} from './glow';
import { HeroProbe, ringDash, shapeAlpha, warnHatch } from './hero';
import { createFxOn } from './index';
import fxSource from './index.ts?raw';
import { WARN } from './palette';

/** Alpha round a ring's line (r = 1 - k), at `n` angles. */
function round(k: number, w: number, n = 720): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 - k;
    out.push(
      shapeAlpha(SHAPE_RING, k, 0, w, 0.5 + 0.5 * r * Math.sin(a), 0.5 + 0.5 * r * Math.cos(a)),
    );
  }
  return out;
}

/** How many separate lit runs (dashes) there are round a sampled circle. */
function runs(xs: number[], on = 0.5): number {
  let n = 0;
  for (let i = 0; i < xs.length; i++) {
    const prev = xs[(i + xs.length - 1) % xs.length]!;
    if (xs[i]! >= on && prev < on) n++;
  }
  return n;
}

describe("the hero's rings are dashed", () => {
  it('a ring with w dashes is broken into exactly that many, with real gaps', () => {
    for (const n of [8, 12, 24]) {
      const xs = round(0.1, n);
      expect(runs(xs)).toBe(n);
      expect(Math.min(...xs)).toBeLessThan(0.02);
      // About half the line is gap.
      const lit = xs.filter((x) => x > 0.5).length / xs.length;
      expect(lit).toBeGreaterThan(0.3);
      expect(lit).toBeLessThan(0.7);
    }
  });

  it('w = 0 is a whole ring (only danger draws one)', () => {
    const xs = round(0.1, 0);
    expect(Math.min(...xs)).toBeGreaterThan(0.9);
  });

  it('the dash count grows with the ring, even and at least 8', () => {
    let last = 0;
    for (const r of [0.3, 1, 1.7, 3, 6]) {
      const n = ringDashes(r);
      expect(n % 2).toBe(0);
      expect(n).toBeGreaterThanOrEqual(8);
      expect(n).toBeGreaterThanOrEqual(last);
      last = n;
    }
    // A dash is centred on each step round, and the gaps fall half way between.
    expect(ringDash(0, 8)).toBeGreaterThan(0.95);
    expect(ringDash(Math.PI / 8, 8)).toBeLessThan(0.05);
  });

  it('the shader and its CPU mirror agree on the dash and the hatch', () => {
    expect(GLOW_WGSL).toContain('in.params.w > 0.5');
    expect(GLOW_WGSL).toContain('gw_hatch');
    expect(GLOW_WGSL).toContain(`WARN_HATCH = ${WARN_HATCH.toFixed(3)}`);
  });
});

describe('every ring says whose it is', () => {
  it("a warning ring is whole and the hero's own is broken, at every size", () => {
    for (const r of [0.4, 1, 1.5, 3, 6, 12]) {
      expect(ringStyleDashes('warn', r)).toBe(0);
      expect(ringStyleDashes('mine', r)).toBe(ringDashes(r));
      expect(ringStyleDashes('mine', r)).toBeGreaterThanOrEqual(8);
    }
  });

  it('has no default: every ring fx draws names its style', () => {
    const src: string = fxSource;
    // The helper's last parameter is a required style, never a defaulted dash flag.
    expect(src).toMatch(/core: number,\s*style: RingStyle,\s*\) =>/);
    expect(src).not.toMatch(/dash = true/);
    const calls = src.match(/^\s*ring\([^;]*\);$/gm) ?? [];
    expect(calls.length).toBeGreaterThan(10);
    for (const c of calls) expect(c, c.trim()).toMatch(/'(mine|warn)'\);$/);
    // The Bell-Eater's and the telegraphs' rings are warnings.
    for (const c of calls.filter((x: string) => /bossX|tg\./.test(x)))
      expect(c).toMatch(/'warn'\);$/);
  });
});

describe('danger is whole and hatched', () => {
  /** Alpha along a line across a filled warning's middle, from (u0, v0) to (u1, v1). */
  const across = (
    shape: number,
    k: number,
    w: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ) => {
    const out: number[] = [];
    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      out.push(shapeAlpha(shape, k, 0, w, u0 + (u1 - u0) * t, v0 + (v1 - v0) * t));
    }
    return out;
  };

  it('its hatching is stronger where the bars are small on screen, as on a phone', () => {
    // A laptop: bars 40 px apart or more, the strength set there, unchanged.
    for (const p of [HATCH_WIDE, 40, 80]) expect(hatchBoost(p)).toBe(1);
    // A phone at the Bell-Eater: bars about 15 px apart.
    expect(hatchBoost(HATCH_NARROW)).toBeCloseTo(HATCH_SMALL_BOOST);
    expect(hatchBoost(15)).toBeGreaterThan(1.8);
    for (let p = 8; p < 40; p++) expect(hatchBoost(p)).toBeGreaterThanOrEqual(hatchBoost(p + 1));
    // The bars stand out of the fill nearly twice as far: bar minus gap, filled, at the centre.
    const bar = (hb: number) => {
      const xs: number[] = [];
      for (let i = 0; i <= 200; i++) {
        const t = i / 200;
        xs.push(shapeAlpha(SHAPE_SECTOR, 1, 0, 4, 0.25 + 0.5 * t, 0.5, hb));
      }
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(bar(hatchBoost(15))).toBeGreaterThan(1.7 * bar(1));
    // Still a hatch, never a solid fill: the brightest bar stays under the rim.
    const peak = shapeAlpha(SHAPE_SECTOR, 1, 0, 4, 0.5 + 0.0, 0.5 + 0.0, HATCH_SMALL_BOOST);
    expect(peak).toBeLessThan(0.6);
    // The shader measures the same thing, before any branch.
    expect(GLOW_WGSL).toContain('dpdx(diag)');
    expect(GLOW_WGSL).toContain('hatch * hb *');
    expect(GLOW_WGSL).toContain('chevron * hb *');
  });

  it('a filled sector is struck through with bars, so it is never a clean ring', () => {
    // A whole circle (w >= 3.5), fully filled: inside the rim, bars and gaps alternate.
    const xs = across(SHAPE_SECTOR, 1, 4, 0.25, 0.5, 0.75, 0.5);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(WARN_HATCH * 0.8);
    // Bars stand out of the fill (the fill itself sits at about WARN_FILL).
    expect(runs(xs, WARN_FILL + 0.08)).toBeGreaterThanOrEqual(2);
    // Every part of a filled warning is lit; a hero's ring is dark inside.
    expect(Math.min(...xs)).toBeGreaterThan(0.05);
    expect(shapeAlpha(SHAPE_RING, 0.1, 0, ringDashes(2), 0.5, 0.5)).toBe(0);
  });

  it("a sector's rim is whole: it is never dashed", () => {
    let min = 1;
    for (let i = 0; i < 720; i++) {
      const a = (i / 720) * Math.PI * 2;
      const r = 0.955;
      min = Math.min(
        min,
        shapeAlpha(
          SHAPE_SECTOR,
          0.5,
          0,
          4,
          0.5 + 0.5 * r * Math.sin(a),
          0.5 + 0.5 * r * Math.cos(a),
        ),
      );
    }
    expect(min).toBeGreaterThan(0.95);
  });

  it('the fill closes in from the rim: lit at the edge first, the middle last', () => {
    // A whole circle, along a radius from the middle (r = 0) to the rim (r = 1).
    const at = (k: number, r: number) => shapeAlpha(SHAPE_SECTOR, k, 0, 4, 0.5, 0.5 + 0.5 * r);
    for (const k of [0.25, 0.5, 0.75]) {
      // Filled from the rim in to 1 - k, dark (only the faint ground) inside it.
      expect(at(k, 1 - k + 0.1), `k ${k}`).toBeGreaterThan(0.15);
      expect(at(k, Math.max(0, 1 - k - 0.15)), `k ${k}`).toBeLessThan(0.1);
    }
    // Just before it lands, all but the very middle is filled.
    expect(at(0.9, 0.2)).toBeGreaterThan(0.15);
    // A lane fills from its two long edges toward the line it runs along.
    const lane = (k: number, ax: number) => shapeAlpha(SHAPE_LANE, k, 0, 0.2, 0.5 + 0.5 * ax, 0.5);
    expect(lane(0.5, 0.6)).toBeGreaterThan(lane(0.5, 0.2) + 0.1);
  });

  it('a filled lane carries chevrons the way the charge goes', () => {
    const xs = across(SHAPE_LANE, 1, 0.2, 0.5, 0.1, 0.5, 0.9);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(WARN_HATCH * 0.8);
    expect(runs(xs, WARN_FILL + 0.08)).toBeGreaterThanOrEqual(2);
  });

  it('a sector on its own box draws exactly the whole-square sector, and nothing is cut off', () => {
    // Wave 14 overdraw: a cleave sits on a quad that holds only the sector (SHAPE_SECTOR_BOX).
    // Every point of the whole 2r square that the sector lights must lie in the box, and draw the
    // same there.
    for (const half of [Math.PI / 6, Math.PI / 3, 1.4]) {
      const side = sectorBoxSide(half);
      for (const k of [0, 0.4, 1]) {
        for (let i = 0; i <= 60; i++) {
          for (let j = 0; j <= 60; j++) {
            const px = -1 + i / 30;
            const py = -1 + j / 30;
            const whole = shapeAlpha(SHAPE_SECTOR, k, 0, half, 0.5 + 0.5 * px, 0.5 + 0.5 * py);
            const u = 0.5 + (0.5 * px) / side;
            const v = (py + SECTOR_BOX_PAD) / (1 + SECTOR_BOX_PAD);
            const inBox = u >= 0 && u <= 1 && v >= 0 && v <= 1;
            if (!inBox) {
              expect(whole, `half ${half} k ${k} at ${px}, ${py}`).toBeLessThan(1e-3);
              continue;
            }
            const box = shapeAlpha(SHAPE_SECTOR_BOX, k, 0, half, u, v);
            expect(box, `half ${half} k ${k} at ${px}, ${py}`).toBeCloseTo(whole, 6);
          }
        }
      }
    }
    // The shader maps the box back the same way.
    expect(GLOW_WGSL).toContain('shape0 == 12u');
  });

  it('the outline drawn over the hero (k = 0) carries no hatching', () => {
    const xs = across(SHAPE_SECTOR, 0, 4, 0.25, 0.5, 0.75, 0.5);
    expect(Math.max(...xs)).toBeLessThan(0.02);
    // The bars themselves are there to be drawn: it is k = 0 that leaves them out.
    const bars = Array.from({ length: 101 }, (_, i) => warnHatch(-1 + i / 50, 0));
    expect(Math.max(...bars)).toBeGreaterThan(0.9);
    expect(Math.min(...bars)).toBeLessThan(0.05);
  });
});

describe('what fx draws for every enemy warning', () => {
  class Recorder extends HeroProbe {
    readonly shapes: {
      shape: number;
      k: number;
      w: number;
      rgb: [number, number, number];
      a: number;
      dark: boolean;
    }[] = [];
    override add(
      m: Float32Array,
      tint: Float32Array,
      prm: Float32Array,
      onTop: boolean,
      dark: boolean,
      veil?: boolean,
    ): void {
      this.shapes.push({
        shape: Math.round(prm[0]!),
        k: prm[1]!,
        w: prm[3]!,
        rgb: [tint[0]!, tint[1]!, tint[2]!],
        a: tint[3]!,
        dark,
      });
      super.add(m, tint, prm, onTop, dark, veil);
    }
  }

  it('is whole and filling: no dashed ring, and a filled shape for every area attack', () => {
    const fake = createFakeDevice();
    const r = new Renderer(fakeRendererGpu(fake));
    const particles = new ParticleSystem(r, { space: 'world', capacity: 1024, blend: 'additive' });
    const fx = createFxOn(r, particles);
    r.camera.setPerspective((40 * Math.PI) / 180, 16 / 9, 0.5, 160);
    r.camera.lookAt([-9.6, 17.3, 9.6], [0, 0, 0]);
    const probe = new Recorder(createBasis());
    fx.setProbe(probe);
    const run = createFakeRun('ground', 0);
    const base: RunView = { ...run.view, ground: [], telegraphs: [], actors: [] };
    const lights = new Lights();
    const kinds: Telegraph['kind'][] = [
      'cleave',
      'slam',
      'charge',
      'toll',
      'rise',
      'stone',
      'earth',
    ];
    let f = 0;
    for (const kind of kinds) {
      for (const t of [0.2, 0.6, 0.95]) {
        const tel: Telegraph = {
          id: 1,
          enemyId: 1,
          kind,
          x: 4,
          z: 3,
          yaw: 0.5,
          r: 3.8,
          arc: kind === 'cleave' ? Math.PI / 3 : Math.PI * 2,
          len: kind === 'charge' ? 14 : 0,
          t,
          grow: 0,
        };
        probe.shapes.length = 0;
        fx.update(1 / 60);
        const frame = r.beginFrame(f / 60, 1 / 60);
        lights.points.length = 0;
        frame.lights = lights;
        fx.draw(frame, r.camera, { ...base, telegraphs: [tel] }, 1);
        r.endFrame();
        f++;
        const dashed = probe.shapes.filter((s) => s.shape === SHAPE_RING && s.w > 0.5);
        expect(dashed, `${kind} at ${t}`).toEqual([]);
        if (kind === 'cleave' || kind === 'slam' || kind === 'charge') {
          expect(
            probe.shapes.some(
              (s) =>
                s.shape === SHAPE_SECTOR || s.shape === SHAPE_SECTOR_BOX || s.shape === SHAPE_LANE,
            ),
            `${kind} at ${t}`,
          ).toBe(true);
        }
        if (kind === 'stone' || kind === 'earth') {
          expect(
            probe.shapes.some((s) => s.shape === SHAPE_SECTOR && s.k > 0),
            `${kind} at ${t}`,
          ).toBe(true);
        }
        // Nothing sparkles: a warning is never a pickup.
        expect(
          probe.shapes.some((s) => s.shape === SHAPE_STAR),
          `${kind} at ${t}`,
        ).toBe(false);
        // Every lit part is the one warning colour (some brightness of WARN), never pale.
        for (const s of probe.shapes) {
          if (s.dark || s.a < 0.01) continue;
          const scale = s.rgb[0] / WARN[0]!;
          expect(s.rgb[1] / WARN[1]!, `${kind} at ${t}`).toBeCloseTo(scale, 3);
          expect(s.rgb[2] / WARN[2]!, `${kind} at ${t}`).toBeCloseTo(scale, 3);
        }
      }
    }
    expect(fake.errors).toEqual([]);
    fx.dispose();
  });
});
