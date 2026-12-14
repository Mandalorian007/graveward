/**
 * The Warden must be found at a glance from every side. The night's camera looks down on him at
 * 52 degrees, so when he walks up the screen it sees his back: once that was a cloak and nothing
 * else, and he was lost. This draws his model from the game camera at eight facings (a small
 * software rasteriser, no GPU) and counts what is in view: bright steel, his violet, and anything that glows (nothing may).
 */
import { describe, expect, it } from 'vitest';
import { wardenBody } from './bodies';
import { WARDEN_BODY_ORDER, WARDEN_GHOST_ORDER } from './warden';

const PITCH = (52 * Math.PI) / 180;
const N = 128;
/** Metres the raster spans. */
const SPAN = 4.4;

interface Seen {
  total: number;
  steel: number;
  violet: number;
  glow: number;
}

/** What the camera sees of the body when it faces `yaw` round from the camera (0 = toward it). */
function look(yaw: number): Seen {
  const g = wardenBody().geometry;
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
    // Turn the body, then look from a camera on +z, raised by the pitch.
    const wx = x * cy + z * sn;
    const wz = -x * sn + z * cy;
    sx[i] = (wx / SPAN + 0.5) * N;
    sy[i] = ((y * cp - wz * sp) / SPAN + 0.2) * N;
    sd[i] = y * sp + wz * cp;
  }
  const depth = new Float32Array(N * N).fill(Number.NEGATIVE_INFINITY);
  const kind = new Uint8Array(N * N);
  const classify = (i: number): number => {
    const r = v[i * 12 + 8];
    const gr = v[i * 12 + 9];
    const b = v[i * 12 + 10];
    if (v[i * 12 + 7] > 0) return 3;
    if (b > gr * 1.4 && r > gr) return 2;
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
  const seen: Seen = { total: 0, steel: 0, violet: 0, glow: 0 };
  for (let o = 0; o < kind.length; o++) {
    if (kind[o] === 0) continue;
    seen.total++;
    if (kind[o] === 1) seen.steel++;
    else if (kind[o] === 2) seen.violet++;
    else if (kind[o] === 3) seen.glow++;
  }
  return seen;
}

describe('the Warden from the game camera', () => {
  const facings = [0, 45, 90, 135, 180, 225, 270, 315];
  const seen = facings.map((deg) => look((deg * Math.PI) / 180));

  it.each(facings.map((deg, i) => [deg, i] as const))(
    'facing %i: steel and violet are in view, and nothing on him glows',
    (_deg, i) => {
      const s = seen[i];
      expect(s.total).toBeGreaterThan(400);
      // Pale steel is what marks him out from the dead: at least a quarter of him, always.
      expect(s.steel / s.total).toBeGreaterThan(0.25);
      // His violet is in view from every side, and never the whole of him.
      expect(s.violet / s.total).toBeGreaterThan(0.08);
      expect(s.violet / s.total).toBeLessThan(0.55);
      // Nothing on him is a light: no part of his body feeds the bloom.
      expect(s.glow).toBe(0);
    },
  );

  it('is about as large on screen from behind as from the front', () => {
    const totals = seen.map((s) => s.total);
    expect(Math.min(...totals) / Math.max(...totals)).toBeGreaterThan(0.6);
  });

  it('draws his hidden shape before his lit body, and both after the world', () => {
    // The lit body must paint over the see-through shape: the other way round, the shape lies
    // over him as a violet wash at every facing.
    expect(WARDEN_GHOST_ORDER).toBeGreaterThan(0);
    expect(WARDEN_BODY_ORDER).toBeGreaterThan(WARDEN_GHOST_ORDER);
  });
});
