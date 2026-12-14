/**
 * The Lamplighter must be found at a glance from every side, and must never be taken for the
 * Warden or for a state. Her colour is checked against the four states, the Warden's violet and
 * the UI's gold; her model is drawn from the game camera at eight facings (a small software
 * rasteriser, no GPU) and what is in view is counted: her green, and the one thing that glows.
 */
import { describe, expect, it } from 'vitest';
import { CLASSES } from '../content/classes';
import { STATE_COLOR, UI_GOLD } from '../rules/types';
import { WARDEN_HEIGHT } from './bodies';
import { LANTERN_POWER, LANTERN_RADIUS } from './lamplighter';
import { LAMPLIGHTER_HEIGHT, lamplighterBody } from './lamplighter-body';
import { HERO_HEX, LAMP_HEX } from './palette';

function hue(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function gap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

describe("the Lamplighter's colour", () => {
  it.each(Object.entries(LAMP_HEX))(
    '%s (%s) is far from every state, the violet and the gold',
    (_n, hex) => {
      const h = hue(hex);
      for (const state of Object.values(STATE_COLOR))
        expect(gap(h, hue(state))).toBeGreaterThanOrEqual(45);
      for (const violet of Object.values(HERO_HEX))
        expect(gap(h, hue(violet))).toBeGreaterThanOrEqual(90);
      // Gold is in the UI only, never in the yard beside her; 40 degrees keeps them apart on a card.
      expect(gap(h, hue(UI_GOLD))).toBeGreaterThanOrEqual(40);
    },
  );
});

const PITCH = (52 * Math.PI) / 180;
const N = 128;
const SPAN = 5.2;

interface Seen {
  total: number;
  green: number;
  pale: number;
  glow: number;
}

/** What the camera sees of the body when it faces `yaw` round from the camera (0 = toward it). */
function look(yaw: number): Seen {
  const g = lamplighterBody().geometry;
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
    if (gr > r * 1.25 && gr > b * 1.6) return 2;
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
  const seen: Seen = { total: 0, green: 0, pale: 0, glow: 0 };
  for (let o = 0; o < kind.length; o++) {
    if (kind[o] === 0) continue;
    seen.total++;
    if (kind[o] === 1) seen.pale++;
    else if (kind[o] === 2) seen.green++;
    else if (kind[o] === 3) seen.glow++;
  }
  return seen;
}

describe('the Lamplighter from the game camera', () => {
  const facings = [0, 45, 90, 135, 180, 225, 270, 315];
  const seen = facings.map((deg) => look((deg * Math.PI) / 180));

  it.each(facings.map((deg, i) => [deg, i] as const))(
    'facing %i: her green is most of her, and only the lantern glows',
    (_deg, i) => {
      const s = seen[i];
      expect(s.total).toBeGreaterThan(300);
      // Her coat is how she is found: at least half of what shows, from every side.
      expect(s.green / s.total).toBeGreaterThan(0.5);
      // The lantern's flame is in view from every side, and it is small: a light she carries,
      // not a glow on her body.
      expect(s.glow).toBeGreaterThan(0);
      expect(s.glow / s.total).toBeLessThan(0.06);
    },
  );

  it('is about as large on screen from behind as from the front', () => {
    const totals = seen.map((s) => s.total);
    expect(Math.min(...totals) / Math.max(...totals)).toBeGreaterThan(0.6);
  });

  it('has no polished plate: no surface on her mirrors the sky', () => {
    expect(lamplighterBody().look.metallic).toBe(0);
  });

  it('is built on the same twelve joints as every other body', () => {
    expect(lamplighterBody().joints).toHaveLength(12);
  });

  it('is a different shape from the Warden: taller, to the top of her pole', () => {
    expect(LAMPLIGHTER_HEIGHT).toBeGreaterThanOrEqual(WARDEN_HEIGHT);
  });

  it('hangs the lantern in front of her, above her head', () => {
    const [, y, z] = lamplighterBody().lantern;
    expect(y).toBeGreaterThan(LAMPLIGHTER_HEIGHT * 0.85);
    expect(z).toBeGreaterThan(0.2);
  });

  it("lights at least the ground the lantern's slow reaches, and stays a small light", () => {
    const reach = CLASSES.lamplighter.lantern?.reach ?? 0;
    expect(LANTERN_RADIUS).toBeGreaterThan(reach);
    expect(LANTERN_RADIUS).toBeLessThan(10);
    // Well under a brazier's power: it never whites out the dead around her.
    expect(LANTERN_POWER).toBeLessThanOrEqual(2.5);
  });
});
