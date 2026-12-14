import { describe, expect, it } from 'vitest';
import { edgeRange } from './view';
import { HERO } from './world';
import {
  ARENA_RADIUS,
  BELL_GRAVE,
  clampToYard,
  districtAt,
  fenceSlide,
  mapE,
  mapN,
  mapX,
  mapZ,
  obstaclesNear,
  pointTo,
  SCORCH_RING,
  YARD_DISTRICTS,
  YARD_HOME_RADIUS,
  YARD_OBSTACLES,
  YARD_SHRINES,
  yardDepth,
} from './yard';

describe('the yard', () => {
  it('is several times the old round yard, and all of it within the bounding radius', () => {
    let cells = 0;
    let far = 0;
    for (let x = -ARENA_RADIUS - 4; x <= ARENA_RADIUS + 4; x += 1) {
      for (let z = -ARENA_RADIUS - 4; z <= ARENA_RADIUS + 4; z += 1) {
        if (yardDepth(x, z) < 0) continue;
        cells++;
        far = Math.max(far, Math.hypot(x, z));
      }
    }
    // The yard it replaces was a 40 m disc.
    expect(cells / (Math.PI * 40 * 40)).toBeGreaterThan(5);
    expect(far).toBeLessThanOrEqual(ARENA_RADIUS);
    expect(far).toBeGreaterThan(ARENA_RADIUS - 4);
    // A crossing takes the best part of a minute.
    expect((2 * far) / HERO.speed).toBeGreaterThan(40);
  });

  it('is one piece: every district can be walked to from the court', () => {
    // Flood over a 1 m grid, keeping a hero's width off the edge and out of the stones.
    const R = ARENA_RADIUS + 2;
    const dim = R * 2 + 1;
    const open = (i: number, j: number) => {
      const x = i - R;
      const z = j - R;
      if (yardDepth(x, z) < HERO.r + 0.5) return false;
      for (const o of YARD_OBSTACLES) {
        if (Math.hypot(o.x - x, o.z - z) < o.r + HERO.r) return false;
      }
      return true;
    };
    const seen = new Uint8Array(dim * dim);
    const queue = [R * dim + R];
    seen[queue[0]!] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      const i = c % dim;
      const j = (c - i) / dim;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= dim || nj >= dim) continue;
        if (seen[nj * dim + ni] || !open(ni, nj)) continue;
        seen[nj * dim + ni] = 1;
        queue.push(nj * dim + ni);
      }
    }
    for (const d of YARD_DISTRICTS) {
      let reached = false;
      for (let a = 0; a < 16 && !reached; a++) {
        const x = Math.round(d.x + Math.cos(a) * d.r * 0.5);
        const z = Math.round(d.z + Math.sin(a) * d.r * 0.5);
        reached = seen[(z + R) * dim + (x + R)] === 1;
      }
      expect(reached, d.name).toBe(true);
    }
    for (const s of YARD_SHRINES) {
      expect(seen[(Math.round(s.z) + R) * dim + (Math.round(s.x) + R)], `${s.kind} shrine`).toBe(1);
    }
  });

  it('lets a walker through every way between two districts, as wide as it is drawn', () => {
    let ways = 0;
    for (let i = 0; i < YARD_DISTRICTS.length; i++) {
      for (let j = i + 1; j < YARD_DISTRICTS.length; j++) {
        const a = YARD_DISTRICTS[i]!;
        const b = YARD_DISTRICTS[j]!;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (d >= a.r + b.r) continue;
        ways++;
        // The middle of the way through: half its width from either corner.
        const along = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
        const half = Math.sqrt(a.r * a.r - along * along);
        const x = a.x + ((b.x - a.x) * along) / d;
        const z = a.z + ((b.z - a.z) * along) / d;
        expect(yardDepth(x, z), `${a.name} to ${b.name}`).toBeGreaterThan(4);
        expect(yardDepth(x, z), `${a.name} to ${b.name}`).toBeCloseTo(half, 3);
        // Walking it from one middle to the other, the fence never stops him.
        const p = { x: 0, z: 0 };
        for (let t = 0; t <= 1; t += 0.02) {
          p.x = a.x + (b.x - a.x) * t;
          p.z = a.z + (b.z - a.z) * t;
          const x0 = p.x;
          const z0 = p.z;
          clampToYard(p, HERO.r + 0.5);
          expect(Math.hypot(p.x - x0, p.z - z0), `${a.name} to ${b.name} at ${t}`).toBeLessThan(
            1e-6,
          );
        }
      }
    }
    expect(ways).toBeGreaterThanOrEqual(10);
  });

  it('the fence puts a point back on the nearest ground and leaves one inside alone', () => {
    const p = { x: 3, z: -4 };
    clampToYard(p, 1);
    expect(p).toEqual({ x: 3, z: -4 });
    for (let a = 0; a < 64; a++) {
      p.x = Math.cos(a) * (ARENA_RADIUS + 20);
      p.z = Math.sin(a) * (ARENA_RADIUS + 20);
      clampToYard(p, 1.5);
      expect(yardDepth(p.x, p.z)).toBeGreaterThanOrEqual(1.5 - 1e-6);
      expect(yardDepth(p.x, p.z)).toBeLessThan(1.5 + 1e-6);
    }
  });

  it('every stone stands inside it, clear of the others, and the start is clear', () => {
    for (const o of YARD_OBSTACLES) {
      expect(
        yardDepth(o.x, o.z),
        `${o.kind} at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}`,
      ).toBeGreaterThan(o.kind === 'tower' ? 1 : o.r);
      expect(Math.hypot(o.x, o.z)).toBeGreaterThan(o.r + 4);
    }
    // Two stones never leave a gap too thin to walk and too wide to read as one wall.
    for (const a of YARD_OBSTACLES) {
      for (const b of YARD_OBSTACLES) {
        if (a === b) continue;
        const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;
        expect(gap, `${a.kind} and ${b.kind}`).toBeGreaterThan(1.5);
      }
    }
    for (const s of YARD_SHRINES) {
      expect(yardDepth(s.x, s.z)).toBeGreaterThan(4);
      for (const o of YARD_OBSTACLES) {
        expect(Math.hypot(o.x - s.x, o.z - s.z) - o.r).toBeGreaterThan(2.5);
      }
    }
  });

  it('every district has a font and a power to walk to, each a walk from the next', () => {
    // The court, where the night starts, keeps the old yard's two fonts and two powers.
    const fonts = new Array(YARD_DISTRICTS.length).fill(0);
    const powers = new Array(YARD_DISTRICTS.length).fill(0);
    for (const s of YARD_SHRINES) (s.kind === 'font' ? fonts : powers)[districtAt(s.x, s.z)]++;
    for (let k = 0; k < fonts.length; k++) {
      const want = YARD_DISTRICTS[k]!.id === 'court' ? 2 : 1;
      expect(fonts[k], `${YARD_DISTRICTS[k]!.name} fonts`).toBe(want);
      expect(powers[k], `${YARD_DISTRICTS[k]!.name} powers`).toBe(want);
    }
    for (const a of YARD_SHRINES) {
      for (const b of YARD_SHRINES) {
        if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(12);
      }
      // None stands on the bell's grave or its burnt ring.
      const gx = mapX(BELL_GRAVE[0], BELL_GRAVE[1]);
      const gz = mapZ(BELL_GRAVE[0], BELL_GRAVE[1]);
      expect(Math.hypot(a.x - gx, a.z - gz)).toBeGreaterThan(SCORCH_RING + 2);
    }
  });

  it('slides a walker along the rail toward the nearer way through, and not along a plain fence', () => {
    const out = { x: 0, z: 0 };
    const court = YARD_DISTRICTS[0]!;
    const gate = YARD_DISTRICTS.find((d) => d.id === 'gate')!;
    // Screen-right of north-east, a stride inside the court's rail: the gate lies anticlockwise.
    const a = (60 * Math.PI) / 180;
    const r = court.r - 1;
    const x = mapX(Math.cos(a) * r, Math.sin(a) * r);
    const z = mapZ(Math.cos(a) * r, Math.sin(a) * r);
    fenceSlide(x, z, 1, out);
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(1, 5);
    // A step along it is nearer the gate yard's middle.
    expect(Math.hypot(x + out.x - gate.x, z + out.z - gate.z)).toBeLessThan(
      Math.hypot(x - gate.x, z - gate.z),
    );
    // The far side of the bell field: plain outer fence, nothing to slide to.
    const field = YARD_DISTRICTS.find((d) => d.id === 'field')!;
    const away = Math.hypot(field.e, field.n);
    const fe = field.e + (field.e / away) * (field.r - 1);
    const fn = field.n + (field.n / away) * (field.r - 1);
    fenceSlide(mapX(fe, fn), mapZ(fe, fn), 1, out);
    expect(out.x).toBe(0);
    expect(out.z).toBe(0);
  });

  it('points at a place off the screen, in screen directions', () => {
    const out = { off: false, sx: 0, sy: 0, dist: 0 };
    // The gate is straight up the screen from the court, far off it.
    const gate = YARD_DISTRICTS.find((d) => d.id === 'gate')!;
    pointTo(0, 0, gate.x, gate.z, out);
    expect(out.off).toBe(true);
    expect(out.sx).toBeCloseTo(0, 5);
    expect(out.sy).toBeCloseTo(1, 5);
    expect(out.dist).toBeCloseTo(70, 5);
    // The vaults are up and to the right; a step away is on screen and needs no pointer.
    const vaults = YARD_DISTRICTS.find((d) => d.id === 'vaults')!;
    pointTo(0, 0, vaults.x, vaults.z, out);
    expect(out.sx).toBeGreaterThan(0.5);
    expect(out.sy).toBeGreaterThan(0.3);
    expect(pointTo(5, 5, 7, 4, out).off).toBe(false);
  });

  it('keeps the court as the first district', () => {
    expect(districtAt(0, 0)).toBe(0);
    expect(YARD_DISTRICTS[0]!.r).toBe(YARD_HOME_RADIUS);
  });

  it('has open ground in the bell field wider than the screen', () => {
    const field = YARD_DISTRICTS.find((d) => d.id === 'field')!;
    let clear = field.r;
    for (const o of YARD_OBSTACLES) {
      clear = Math.min(clear, Math.hypot(o.x - field.x, o.z - field.z) - o.r);
    }
    expect(clear).toBeGreaterThan(edgeRange().max);
  });

  it('finds the stones near a point without looking at all of them', () => {
    for (let k = 0; k < 400; k++) {
      const x = Math.sin(k * 12.9898) * ARENA_RADIUS;
      const z = Math.cos(k * 78.233) * ARENA_RADIUS;
      const near = obstaclesNear(x, z);
      for (const o of YARD_OBSTACLES) {
        if (Math.hypot(o.x - x, o.z - z) < o.r + 4) expect(near).toContain(o);
      }
    }
    expect(obstaclesNear(1e6, 0)).toHaveLength(0);
  });

  it('map and world coordinates turn into each other', () => {
    expect(mapE(mapX(12, -7), mapZ(12, -7))).toBeCloseTo(12);
    expect(mapN(mapX(12, -7), mapZ(12, -7))).toBeCloseTo(-7);
    // Up the screen is +x, -z.
    expect(mapX(0, 1)).toBeGreaterThan(0);
    expect(mapZ(0, 1)).toBeLessThan(0);
  });
});
