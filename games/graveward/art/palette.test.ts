import { describe, expect, it } from 'vitest';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { BRASS_HEX, FIRE_HEX, GLOW_HEX, HERO_HEX, LAMP_HEX, SURFACE } from './palette';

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

/** OKLab (L, a, b) of an sRGB hex: distances here are distances the eye sees. */
function oklab(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = lin((n >> 16) & 255);
  const g = lin((n >> 8) & 255);
  const bl = lin(n & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const okDist = (x: string, y: string): number => {
  const [a, b] = [oklab(x), oklab(y)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
const okHue = (hex: string): number => {
  const [, a, b] = oklab(hex);
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
};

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
/**
 * The cloak's red sits near Named's hue, so it is held apart by distance as the eye sees it
 * (OKLab), not by hue: at least as far from every state colour as Pinned is from Named (0.31),
 * and darker than all of them by a wide margin, so no light can lift it into one.
 */
const HERO_DIST = 0.29;
const HERO_MAX_L = 0.45;
/** Nothing else in the world may sit within this hue (sRGB, degrees) of the cloak and show colour. */
const HERO_HUE_BAND = 20;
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

  it.each(world)('%s (%s) is too grey to read as any hue', (_name, hex) => {
    const [, s, v, chroma] = hsv(hex);
    expect(chroma).toBeLessThanOrEqual(WORLD_CHROMA);
    // Below this value a colour is a shade of black; its saturation is a ratio of tiny numbers.
    if (v >= 0.25) expect(s).toBeLessThanOrEqual(WORLD_SAT);
  });

  it('the state colours themselves fail the world ceiling by a wide margin', () => {
    for (const c of Object.values(STATE_COLOR)) expect(hsv(c)[3]).toBeGreaterThan(WORLD_CHROMA * 3);
  });

  it.each(hero)('%s (%s), the cloak, cannot be taken for a state, the gold or bone', (_n, hex) => {
    for (const c of Object.values(STATE_COLOR)) expect(okDist(hex, c)).toBeGreaterThan(HERO_DIST);
    expect(okDist(hex, UI_GOLD)).toBeGreaterThan(HERO_DIST);
    expect(okDist(hex, SURFACE.bone)).toBeGreaterThan(HERO_DIST);
    expect(okDist(hex, LAMP_HEX.coat)).toBeGreaterThan(0.15);
    // A dark cloth: far darker than any state colour (they sit at 0.67 and up).
    expect(oklab(hex)[0]).toBeLessThan(HERO_MAX_L);
    for (const c of Object.values(STATE_COLOR))
      expect(oklab(c)[0] - oklab(hex)[0]).toBeGreaterThan(0.25);
  });

  it('the cloak is red, and the only red in the world', () => {
    expect(okHue(HERO_HEX.cloak)).toBeGreaterThan(15);
    expect(okHue(HERO_HEX.cloak)).toBeLessThan(35);
    const cloak = hsv(HERO_HEX.cloak)[0];
    for (const [name, hex] of [...world, ...fire, ...Object.entries(BRASS_HEX)]) {
      const [h, s, v] = hsv(hex);
      // Near-grey and near-black have no hue to speak of.
      if (s < 0.12 || v < 0.2) continue;
      expect(hueGap(h, cloak), `${name} is in the Warden's red`).toBeGreaterThan(HERO_HUE_BAND);
    }
  });

  it.each(Object.entries(BRASS_HEX))(
    '%s (%s), his trim, is warm but cannot be taken for Candlelight, the gold, bone or her coat',
    (_n, hex) => {
      const [, , v, chroma] = hsv(hex);
      // Like the fires: under half of Candlelight's chroma, and darker than it and the gold.
      expect(chroma).toBeLessThanOrEqual(hsv(STATE_COLOR.candlelight)[3] * 0.5);
      expect(v).toBeLessThan(hsv(STATE_COLOR.candlelight)[2] * 0.75);
      for (const c of Object.values(STATE_COLOR)) expect(okDist(hex, c)).toBeGreaterThan(0.15);
      expect(okDist(hex, UI_GOLD)).toBeGreaterThan(0.25);
      // Metal, not bone: more than three times bone's colour.
      const okC = (x: string) => Math.hypot(oklab(x)[1], oklab(x)[2]);
      expect(okC(hex)).toBeGreaterThan(okC(SURFACE.bone) * 3);
      expect(okDist(hex, SURFACE.bone)).toBeGreaterThan(0.12);
      // And not the Lamplighter's olive drab: a third of the way round from it to orange.
      expect(okDist(hex, LAMP_HEX.coat)).toBeGreaterThan(0.1);
      expect(hueGap(okHue(hex), okHue(LAMP_HEX.coat))).toBeGreaterThan(30);
    },
  );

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
    const used = new Set(
      [...world, ...fire, ...hero, ...Object.entries(BRASS_HEX)].map(([, hex]) =>
        hex.toLowerCase(),
      ),
    );
    for (const c of [...Object.values(STATE_COLOR), UI_GOLD])
      expect(used.has(c.toLowerCase())).toBe(false);
  });
});
