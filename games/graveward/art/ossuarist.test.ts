/**
 * The Ossuarist must be found at a glance from every side, in a crowd of the pale dead, and must
 * never be taken for another class or for a state. His colour is checked against the four
 * states, the UI's gold, the dead's bone and grave-clothes, the Lamplighter's olive and the
 * Warden's red and steel; his model is drawn from the game camera at eight facings (a small
 * software rasteriser, no GPU) and what is in view is counted: his umber, and that nothing glows.
 */
import { describe, expect, it } from 'vitest';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { OSSUARIST_HEIGHT, ossuaristBody } from './ossuarist-body';
import { LAMP_HEX, OSS_HEX, SURFACE } from './palette';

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
const chroma = (hex: string) => Math.hypot(oklab(hex)[1], oklab(hex)[2]);
const hueOf = (hex: string) => (Math.atan2(oklab(hex)[2], oklab(hex)[1]) * 180) / Math.PI;
const dist = (x: string, y: string) => {
  const [a, b] = [oklab(x), oklab(y)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
const gap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

/** The Warden's new look (the pitch scene): a deep red cloak and steel plate. */
const WARDEN_RED = '#6e1418';
const STEEL = '#8a9099';
/** The old violet Warden (before D-010's amendment): no class may drift back toward it. */
const OLD_VIOLET = ['#8f52c4', '#523a6c', '#c3a2e6'];
/** The dead, in what they are made of. */
const DEAD = [SURFACE.bone, SURFACE.boneDark, SURFACE.boneOld, SURFACE.shroud, SURFACE.wraith];
const luma = (hex: string) => oklab(hex)[0];

describe("the Ossuarist's colour", () => {
  it.each(Object.entries(OSS_HEX))(
    '%s (%s) cannot be taken for a state, the gold, or another class',
    (_n, hex) => {
      for (const state of Object.values(STATE_COLOR))
        expect(dist(hex, state)).toBeGreaterThan(0.15);
      expect(dist(hex, UI_GOLD)).toBeGreaterThan(0.2);
      // Cloth, not a light: well under the chroma of any state colour.
      expect(chroma(hex)).toBeLessThan(0.09);
      // Not the Warden: neither his red (in hue) nor his steel (in chroma).
      expect(gap(hueOf(hex), hueOf(WARDEN_RED))).toBeGreaterThan(30);
      expect(chroma(hex)).toBeGreaterThan(chroma(STEEL) + 0.02);
      // Nowhere near violet, nor any shade of the old violet Warden.
      for (const violet of OLD_VIOLET) expect(gap(hueOf(hex), hueOf(violet))).toBeGreaterThan(90);
      // Not the Lamplighter: browner than her olive, round the wheel toward red.
      expect(gap(hueOf(hex), hueOf(LAMP_HEX.coat))).toBeGreaterThan(20);
    },
  );

  it('his coat is a dark shape among the pale dead, and warmer than their grave-clothes', () => {
    for (const dead of DEAD) expect(dist(OSS_HEX.coat, dead)).toBeGreaterThan(0.07);
    for (const bone of [SURFACE.bone, SURFACE.boneDark, SURFACE.boneOld])
      expect(luma(bone) - luma(OSS_HEX.coat)).toBeGreaterThan(0.15);
    // The dead's cloth is a grey; his is a colour.
    expect(chroma(OSS_HEX.coat)).toBeGreaterThan(chroma(SURFACE.shroud) * 5);
    expect(chroma(OSS_HEX.coat)).toBeGreaterThan(chroma(SURFACE.turf) * 1.6);
  });

  it('is told from candlelight by darkness and dullness, not only by hue', () => {
    expect(dist(OSS_HEX.coat, STATE_COLOR.candlelight)).toBeGreaterThan(0.3);
    expect(luma(STATE_COLOR.candlelight) - luma(OSS_HEX.coat)).toBeGreaterThan(0.25);
    expect(chroma(STATE_COLOR.candlelight)).toBeGreaterThan(chroma(OSS_HEX.coat) * 1.8);
  });
});

const PITCH = (52 * Math.PI) / 180;
const N = 128;
const SPAN = 5.2;

interface Seen {
  total: number;
  coat: number;
  pale: number;
  glow: number;
}

/** What the camera sees of the body when it faces `yaw` round from the camera (0 = toward it). */
function look(yaw: number): Seen {
  const g = ossuaristBody().geometry;
  const v = g.vertices;
  const idx = g.indices;
  const count = v.length / 12;
  const sx = new Float32Array(count);
  const sy = new Float32Array(count);
  const sd = new Float32Array(count);
  const cy = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const cp = Math.cos(PITCH);
  const sp = Math.sin(PITCH);
  for (let i = 0; i < count; i++) {
    const x = v[i * 12];
    const y = v[i * 12 + 1];
    const z = v[i * 12 + 2];
    const wx = x * cy + z * sn;
    const wz = -x * sn + z * cy;
    sx[i] = (wx / SPAN + 0.5) * N;
    sy[i] = ((y * cp - wz * sp) / SPAN + 0.25) * N;
    sd[i] = y * sp + wz * cp;
  }
  const depth = new Float32Array(N * N).fill(Number.NEGATIVE_INFINITY);
  const kind = new Uint8Array(N * N);
  const classify = (i: number): number => {
    const r = v[i * 12 + 8];
    const gr = v[i * 12 + 9];
    const b = v[i * 12 + 10];
    if (v[i * 12 + 7] > 0) return 3;
    // His coat: umber, so red over green over blue, and blue well under red.
    if (r > gr && gr > b && b < 0.5 * r) return 2;
    const lum = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    return lum > 0.16 ? 1 : 4;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    const b = idx[t + 1];
    const c = idx[t + 2];
    const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]);
    if (Math.abs(area) < 1e-9) continue;
    const k = classify(a);
    const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[c])));
    const x1 = Math.min(N - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c])));
    const y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c])));
    const y1 = Math.min(N - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const fx = px + 0.5;
        const fy = py + 0.5;
        const w0 = ((sx[b] - fx) * (sy[c] - fy) - (sx[c] - fx) * (sy[b] - fy)) / area;
        const w1 = ((sx[c] - fx) * (sy[a] - fy) - (sx[a] - fx) * (sy[c] - fy)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = w0 * sd[a] + w1 * sd[b] + w2 * sd[c];
        const o = py * N + px;
        if (d > depth[o]) {
          depth[o] = d;
          kind[o] = k;
        }
      }
    }
  }
  const seen: Seen = { total: 0, coat: 0, pale: 0, glow: 0 };
  for (let o = 0; o < kind.length; o++) {
    if (kind[o] === 0) continue;
    seen.total++;
    if (kind[o] === 1) seen.pale++;
    else if (kind[o] === 2) seen.coat++;
    else if (kind[o] === 3) seen.glow++;
  }
  return seen;
}

describe('the Ossuarist from the game camera', () => {
  const facings = [0, 45, 90, 135, 180, 225, 270, 315];
  const seen = facings.map((deg) => look((deg * Math.PI) / 180));

  it.each(facings.map((deg, i) => [deg, i] as const))(
    'facing %i: his umber is most of him, and nothing on him glows',
    (_deg, i) => {
      const s = seen[i];
      expect(s.total).toBeGreaterThan(300);
      // His coat and the chest on his back are how he is found: over half of him from every side.
      expect(s.coat / s.total).toBeGreaterThan(0.5);
      // Nothing on him is pale like the dead's bone, past a sliver of seam.
      expect(s.pale / s.total).toBeLessThan(0.08);
      expect(s.glow).toBe(0);
    },
  );

  it('is about as large on screen from behind as from the front', () => {
    const totals = seen.map((s) => s.total);
    expect(Math.min(...totals) / Math.max(...totals)).toBeGreaterThan(0.6);
  });

  it('has no polished plate: no surface on him mirrors the sky', () => {
    expect(ossuaristBody().look.metallic).toBe(0);
  });

  it('is built on the same twelve joints as every other body', () => {
    expect(ossuaristBody().joints).toHaveLength(12);
  });

  it('fits the box fx keeps clear round the hero', () => {
    expect(OSSUARIST_HEIGHT).toBeLessThanOrEqual(2.3);
    let top = 0;
    const v = ossuaristBody().geometry.vertices;
    for (let i = 1; i < v.length; i += 12) top = Math.max(top, v[i]!);
    expect(top).toBeLessThanOrEqual(OSSUARIST_HEIGHT + 0.05);
    expect(top).toBeGreaterThan(OSSUARIST_HEIGHT - 0.1);
  });
});
