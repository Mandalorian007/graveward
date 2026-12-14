import { describe, expect, it } from 'vitest';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { GLOW_HEX, SURFACE } from './palette';

/** Hue (degrees), saturation and value of an sRGB hex colour. */
function hsv(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [(h * 60 + 360) % 360, max > 0 ? d / max : 0, max];
}

function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

/** A colour reads as a hue only when it is both saturated and bright enough to see. */
const SAT = 0.35;
const VAL = 0.25;
/** Saturated colours keep at least this far from every state hue. */
const GAP = 18;

describe('world palette', () => {
  const entries = [...Object.entries(SURFACE), ...Object.entries(GLOW_HEX)];
  const states = Object.values(STATE_COLOR).map((c) => hsv(c)[0]);

  it.each(entries)('%s (%s) stays clear of the state hues', (_name, hex) => {
    const [h, s, v] = hsv(hex);
    if (s < SAT || v < VAL) return;
    for (const sh of states) expect(hueGap(h, sh)).toBeGreaterThanOrEqual(GAP);
  });

  it('never uses the state colours or UI gold themselves', () => {
    const used = new Set(entries.map(([, hex]) => hex.toLowerCase()));
    for (const c of [...Object.values(STATE_COLOR), UI_GOLD])
      expect(used.has(c.toLowerCase())).toBe(false);
  });

  it('keeps braziers redder than candlelight', () => {
    const candle = hsv(STATE_COLOR.candlelight)[0];
    expect(hsv(GLOW_HEX.brazier)[0]).toBeLessThan(candle - GAP);
    expect(hsv(GLOW_HEX.brazierCore)[0]).toBeLessThan(candle - GAP);
  });
});
