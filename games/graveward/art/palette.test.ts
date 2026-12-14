import { describe, expect, it } from 'vitest';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { FIRE_HEX, GLOW_HEX, HERO_HEX, SURFACE } from './palette';

/** Hue (degrees), saturation, value and chroma (max - min) of an sRGB hex colour. */
function hsv(hex: string): [number, number, number, number] {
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
  return [(h * 60 + 360) % 360, max > 0 ? d / max : 0, max, d];
}

function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

/**
 * The world's ceilings. Chroma (max - min channel) is how much colour a surface can show at all;
 * the state colours sit between 0.56 and 0.82. Saturation guards the brighter entries, where a
 * small chroma would still read as a tint.
 */
const WORLD_CHROMA = 0.13;
const WORLD_SAT = 0.22;
/** The cloak keeps at least this far from every state hue. */
const HERO_GAP = 45;
/**
 * The fires are warm, so their hue sits near Candlelight's and not far from Named's. They are
 * told apart by chroma instead: a fire may show at most this share of the weakest state's.
 */
const FIRE_CHROMA_SHARE = 0.72;
/** And the fires stay warm: between red and yellow. */
const FIRE_HUE = [10, 50] as const;

describe('world palette', () => {
  const world = [...Object.entries(SURFACE), ...Object.entries(GLOW_HEX)];
  const fire = Object.entries(FIRE_HEX);
  const hero = Object.entries(HERO_HEX);
  const states = Object.values(STATE_COLOR).map((c) => hsv(c)[0]);

  it.each(world)('%s (%s) is too grey to read as any hue', (_name, hex) => {
    const [, s, v, chroma] = hsv(hex);
    expect(chroma).toBeLessThanOrEqual(WORLD_CHROMA);
    // Below this value a colour is a shade of black; its saturation is a ratio of tiny numbers.
    if (v >= 0.25) expect(s).toBeLessThanOrEqual(WORLD_SAT);
  });

  it('the state colours themselves fail the world ceiling by a wide margin', () => {
    for (const c of Object.values(STATE_COLOR)) expect(hsv(c)[3]).toBeGreaterThan(WORLD_CHROMA * 3);
  });

  it.each(hero)('%s (%s), the cloak, stays far from every state hue', (_name, hex) => {
    const [h] = hsv(hex);
    for (const sh of states) expect(hueGap(h, sh)).toBeGreaterThanOrEqual(HERO_GAP);
    expect(hueGap(h, hsv(UI_GOLD)[0])).toBeGreaterThanOrEqual(HERO_GAP);
  });

  it.each(fire)('%s (%s), the fire, is warm but far paler than any state colour', (_name, hex) => {
    const [h, , v, chroma] = hsv(hex);
    const weakest = Math.min(...Object.values(STATE_COLOR).map((c) => hsv(c)[3]));
    expect(chroma).toBeLessThanOrEqual(weakest * FIRE_CHROMA_SHARE);
    expect(chroma).toBeLessThanOrEqual(hsv(STATE_COLOR.candlelight)[3] * 0.5);
    expect(chroma).toBeLessThanOrEqual(hsv(STATE_COLOR.named)[3] * 0.55);
    expect(h).toBeGreaterThanOrEqual(FIRE_HUE[0]);
    expect(h).toBeLessThanOrEqual(FIRE_HUE[1]);
    expect(v).toBeGreaterThan(0.9);
  });

  it('never uses the state colours or UI gold themselves', () => {
    const used = new Set([...world, ...fire, ...hero].map(([, hex]) => hex.toLowerCase()));
    for (const c of [...Object.values(STATE_COLOR), UI_GOLD])
      expect(used.has(c.toLowerCase())).toBe(false);
  });
});
