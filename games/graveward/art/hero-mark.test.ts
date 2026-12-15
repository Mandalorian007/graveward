/**
 * The hero mark is the one shape on the field that means "you": four bracket arcs and a pointer
 * at his facing, pale on soot, never filled and never a state's colour or the UI's gold.
 */
import { describe, expect, it } from 'vitest';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { framePull, NIGHT_FOV } from '../scenes/framing';
import {
  dashAlpha,
  MARK_LINE,
  MARK_SIZE,
  MARK_WIDE,
  markAlpha,
  markScale,
  markWeight,
  REACH_RING_WGSL,
  reachDashes,
} from './hero-mark';
import { GLOW_HEX } from './palette';

/** A point at radius `r` (quad half-widths) and angle `a` (rad, 0 = his facing, +v). */
const at = (r: number, a: number) =>
  markAlpha(0.5 + 0.5 * r * Math.sin(a), 0.5 + 0.5 * r * Math.cos(a));

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

describe('the hero mark', () => {
  it('sits about a metre out from his feet, clear of his body', () => {
    const r = MARK_LINE * MARK_SIZE * 0.5;
    expect(r).toBeGreaterThan(0.85);
    expect(r).toBeLessThan(1.15);
  });

  it('is four bracket arcs: lit on the diagonals, broken front, back and to the sides', () => {
    for (const d of [45, 135, 225, 315])
      expect(at(MARK_LINE, (d * Math.PI) / 180).lit).toBeGreaterThan(0.9);
    for (const d of [90, 180, 270])
      expect(at(MARK_LINE, (d * Math.PI) / 180).lit).toBeLessThan(0.05);
    // In front, the line is broken too; the pointer stands outside it.
    expect(at(MARK_LINE, 0).lit).toBeLessThan(0.05);
  });

  it('points the way he faces, and only that way', () => {
    expect(at(0.86, 0).lit).toBeGreaterThan(0.9);
    for (const d of [90, 180, 270]) expect(at(0.86, (d * Math.PI) / 180).lit).toBeLessThan(0.05);
  });

  it('is never filled: what stands inside it is not veiled', () => {
    for (const r of [0, 0.2, 0.4, 0.55]) {
      for (let d = 0; d < 360; d += 15) {
        const s = at(r, (d * Math.PI) / 180);
        expect(s.lit).toBe(0);
        expect(s.soot).toBe(0);
      }
    }
  });

  it('has a soot band under its line, so it reads on pale bone as well as dark grass', () => {
    const s = at(MARK_LINE + 0.06, Math.PI / 4);
    expect(s.soot).toBeGreaterThan(0.9);
    expect(s.lit).toBe(0);
  });

  it("is drawn in moon-silver: no state's hue and not the UI's gold", () => {
    const [r, g, b] = rgb(GLOW_HEX.sword);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.1);
    for (const hex of [...Object.values(STATE_COLOR), UI_GOLD]) {
      const [sr, sg, sb] = rgb(hex);
      expect(Math.max(sr, sg, sb) - Math.min(sr, sg, sb)).toBeGreaterThan(0.25);
    }
  });
});

describe("a class's reach ring", () => {
  it('is dashed: a broken line is yours, a whole one is danger', () => {
    for (const reach of [2, 3.5, 5]) {
      const n = reachDashes(reach);
      expect(n % 2).toBe(0);
      expect(n).toBeGreaterThanOrEqual(8);
      let lit = 0;
      for (let i = 0; i < 720; i++) if (dashAlpha((i / 720) * Math.PI * 2, n) > 0.5) lit++;
      expect(lit / 720).toBeGreaterThan(0.3);
      expect(lit / 720).toBeLessThan(0.7);
    }
    expect(REACH_RING_WGSL).toContain('in.params.z');
  });
});

/** CSS px a metre of ground spans across the screen at the focus, for a window `w` x `h`. */
function pxPerMetre(w: number, h: number): number {
  const aspect = w / h;
  const dist = 22 * framePull(aspect, 22);
  return h / (2 * dist * Math.tan(NIGHT_FOV / 2));
}

describe('the hero mark on a small screen', () => {
  const phone = 390 / 844;

  it('never grows on a desktop or laptop window', () => {
    for (const a of [16 / 9, 1366 / 768, 16 / 10, 4 / 3, 1.1, MARK_WIDE, 21 / 9])
      expect(markScale(a)).toBe(1);
    expect(markWeight(1)).toBe(1);
  });

  it('grows only where the camera stands back, and the two agree on where that starts', () => {
    // Where framePull starts to pull, the mark starts to grow; just wider, neither does.
    expect(framePull(MARK_WIDE + 0.01, 22)).toBe(1);
    expect(framePull(MARK_WIDE - 0.02, 22)).toBeGreaterThan(1);
    expect(markScale(MARK_WIDE - 0.02)).toBeGreaterThan(1);
    // It grows back part of the pull: always less than the camera stands back.
    for (const a of [1, 0.8, 0.6, phone, 0.4]) {
      expect(markScale(a)).toBeLessThan(framePull(a, 22) + 1e-6);
      expect(markScale(a)).toBeGreaterThanOrEqual(markScale(a + 0.05));
    }
  });

  it('reads on an upright phone: a ring over 30 px across its radius, a line over 2 px', () => {
    const s = markScale(phone);
    const w = markWeight(s);
    const ppm = pxPerMetre(390, 844);
    const radiusPx = MARK_LINE * MARK_SIZE * 0.5 * s * ppm;
    // Desktop: 1366 x 768, the size players already read.
    const desk = MARK_LINE * MARK_SIZE * 0.5 * pxPerMetre(1366, 768);
    expect(radiusPx).toBeGreaterThan(30);
    expect(radiusPx).toBeGreaterThan(0.65 * desk);
    // But never bigger than on a laptop, and under a tenth of the phone's width.
    expect(radiusPx).toBeLessThan(desk);
    expect(2 * radiusPx).toBeLessThan(0.2 * 390);
    // The line's width (where it is at least half lit), in CSS px.
    let lit = 0;
    for (let r = 0.5; r < 1; r += 0.0005) if (at2(r, Math.PI / 4, w).lit > 0.5) lit += 0.0005;
    const linePx = lit * MARK_SIZE * 0.5 * s * ppm;
    expect(linePx).toBeGreaterThan(2);
  });

  it('keeps its shape at the heavier weight: still never filled, still broken at the sides', () => {
    const w = markWeight(markScale(0.3));
    for (const d of [90, 180, 270]) expect(at2(MARK_LINE, (d * Math.PI) / 180, w).lit).toBe(0);
    for (const r of [0, 0.3, 0.5])
      for (let d = 0; d < 360; d += 15) {
        const m = at2(r, (d * Math.PI) / 180, w);
        expect(m.lit + m.soot).toBe(0);
      }
    // And it stays inside its quad: nothing lit at the quad's edge.
    for (let d = 0; d < 360; d += 5) expect(at2(0.999, (d * Math.PI) / 180, w).lit).toBe(0);
  });
});

function at2(r: number, a: number, w: number) {
  return markAlpha(0.5 + 0.5 * r * Math.sin(a), 0.5 + 0.5 * r * Math.cos(a), w);
}
