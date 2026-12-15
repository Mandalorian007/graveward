/**
 * The one warning colour (w12, proposed amendment to D-019/D-020): every enemy warning is drawn
 * in `WARN`, and its hue must sit clearly apart from everything else that speaks on screen. The
 * four states, the UI's pale gold, the three classes' cloth, the Warden's brass and the pale
 * whites of the hero's own rings. Distances are OKLCh hue, which is what the eye sees.
 */
import { describe, expect, it } from 'vitest';
import { BRASS_HEX, HERO_HEX, LAMP_HEX, OSS_HEX } from '../art/palette';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { NEUTRAL, WARN, WARN_HEX } from './palette';

/** OKLab of a linear sRGB triple. */
function oklabLin(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function oklab(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return oklabLin(lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255));
}
const hueOf = ([, a, b]: [number, number, number]) =>
  ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
const chromaOf = ([, a, b]: [number, number, number]) => Math.hypot(a, b);
const gap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

describe('the one warning colour', () => {
  const warn = oklab(WARN_HEX);
  const hue = hueOf(warn);

  it('sits well apart from every hue that already means something', () => {
    const reserved: [string, string, number][] = [
      ...Object.entries(STATE_COLOR).map(
        ([k, v]) => [`state ${k}`, v, 45] as [string, string, number],
      ),
      ['UI gold', UI_GOLD, 45],
      ["the Warden's cloak", HERO_HEX.cloak, 45],
      ["the Lamplighter's coat", LAMP_HEX.coat, 45],
      ["the Ossuarist's coat", OSS_HEX.coat, 45],
      ["the Warden's brass", BRASS_HEX.brass, 45],
    ];
    for (const [name, hex, min] of reserved) {
      expect(gap(hue, hueOf(oklab(hex))), name).toBeGreaterThanOrEqual(min);
    }
  });

  it('is a strong colour, never the pale white of the hero or the bloom', () => {
    // As saturated as a state mark (the states sit at OKLCh chroma 0.15 to 0.25).
    expect(chromaOf(warn)).toBeGreaterThan(0.15);
    // Far from white and from the ash-white of the hero's own rings and of a landed blow.
    const white = oklab('#ffffff');
    const pale = oklabLin(NEUTRAL.bone[0]!, NEUTRAL.bone[1]!, NEUTRAL.bone[2]!);
    for (const p of [white, pale]) {
      expect(Math.hypot(warn[0] - p[0], warn[1] - p[1], warn[2] - p[2])).toBeGreaterThan(0.2);
    }
  });

  it('is not near any other coloured fx light', () => {
    for (const [name, c] of Object.entries(NEUTRAL)) {
      const lab = oklabLin(c[0]!, c[1]!, c[2]!);
      if (chromaOf(lab) < 0.06) continue;
      expect(gap(hue, hueOf(lab)), name).toBeGreaterThan(40);
    }
  });

  it('is the linear form of its hex', () => {
    const lab = oklabLin(WARN[0]!, WARN[1]!, WARN[2]!);
    expect(gap(hueOf(lab), hue)).toBeLessThan(2);
  });
});
