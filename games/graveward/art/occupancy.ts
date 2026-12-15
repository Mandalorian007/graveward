/**
 * Where the dead stand, for the yard's clearing (wave 13). A coarse bit grid round the hero,
 * `OCC_N` x `OCC_N` cells of `OCC_CELL` m, filled each frame from the crowd and sent to the stone
 * material as one small uniform block. `fs_stone` follows each pixel's line of sight down to a
 * dead man's chest and, where it lands on a cell with one of the dead in it, thins a tall tree,
 * tomb or roof as the clearing round the hero does: so a far yew or a crypt never hides what is
 * coming. Headstones and low walls stay whole (only what stands above `CLEAR_LOW` thins).
 *
 * Pure: no GPU here, so it is tested in Node.
 */
import type { EnemyView } from '../rules/types';

/** Cells across (and down). 32 x 1.25 m = 40 m, more than a laptop's view round the hero. */
export const OCC_N = 32;
/** One cell, m. */
export const OCC_CELL = 1.25;
/** How far past a body's own radius its cells reach, m (an arm, a swing). */
export const OCC_PAD = 0.35;
/** u32 words in the grid. */
export const OCC_WORDS = (OCC_N * OCC_N) / 32;
/** The block: origin (x0, z0, cell, on), then the bits as `array<vec4u, OCC_WORDS / 4>`. */
export const OCC_BYTES = 16 + OCC_WORDS * 4;

/** The grid and its block, made once and filled each frame. */
export interface Occupancy {
  /** The block as sent to the GPU (`OCC_BYTES`). */
  readonly buffer: ArrayBuffer;
  readonly origin: Float32Array;
  readonly bits: Uint32Array;
}

export function createOccupancy(): Occupancy {
  const buffer = new ArrayBuffer(OCC_BYTES);
  return { buffer, origin: new Float32Array(buffer, 0, 4), bits: new Uint32Array(buffer, 16) };
}

/**
 * Fill the grid round (`hx`, `hz`) from the crowd: every one of the dead that has risen and is
 * not yet gone marks the cells its body (radius `radius[kind]` + `OCC_PAD`) covers. The grid is
 * snapped to whole cells, so it does not swim as the hero walks. `on` false clears it.
 */
export function fillOccupancy(
  o: Occupancy,
  e: EnemyView,
  radius: ArrayLike<number>,
  hx: number,
  hz: number,
  on: boolean,
): void {
  const bits = o.bits;
  bits.fill(0);
  const half = (OCC_N * OCC_CELL) / 2;
  const x0 = Math.floor((hx - half) / OCC_CELL) * OCC_CELL;
  const z0 = Math.floor((hz - half) / OCC_CELL) * OCC_CELL;
  o.origin[0] = x0;
  o.origin[1] = z0;
  o.origin[2] = OCC_CELL;
  o.origin[3] = on ? 1 : 0;
  if (!on) return;
  const inv = 1 / OCC_CELL;
  for (let i = 0; i < e.count; i++) {
    if (e.phase[i] === 2) continue;
    const r = (radius[e.kind[i]] ?? 0.5) + OCC_PAD;
    const cx0 = Math.max(0, Math.floor((e.x[i] - r - x0) * inv));
    const cx1 = Math.min(OCC_N - 1, Math.floor((e.x[i] + r - x0) * inv));
    const cz0 = Math.max(0, Math.floor((e.z[i] - r - z0) * inv));
    const cz1 = Math.min(OCC_N - 1, Math.floor((e.z[i] + r - z0) * inv));
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * OCC_N;
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = row + cx;
        bits[c >> 5] |= 1 << (c & 31);
      }
    }
  }
}

/** Whether the cell under (`x`, `z`) holds one of the dead (the CPU mirror of `gw_occ`). */
export function occupied(o: Occupancy, x: number, z: number): boolean {
  if (o.origin[3] < 0.5) return false;
  const cx = Math.floor((x - o.origin[0]) / o.origin[2]);
  const cz = Math.floor((z - o.origin[1]) / o.origin[2]);
  if (cx < 0 || cz < 0 || cx >= OCC_N || cz >= OCC_N) return false;
  const c = cz * OCC_N + cx;
  return ((o.bits[c >> 5] >>> (c & 31)) & 1) === 1;
}

/**
 * The WGSL side: the block at `@group(1) @binding(0)` and `gw_occ(p)`, 0..1, how much of the
 * dead stands at `p` (xz), blended across the four nearest cells so the thinning's edge is soft.
 */
export const OCC_WGSL = /* wgsl */ `
struct GwOcc {
  origin: vec4f,
  bits: array<vec4u, ${OCC_WORDS / 4}>,
}
@group(1) @binding(0) var<uniform> gwOcc: GwOcc;

fn gw_occ_cell(cx: i32, cz: i32) -> f32 {
  if (cx < 0 || cz < 0 || cx >= ${OCC_N} || cz >= ${OCC_N}) { return 0.0; }
  let c = u32(cz * ${OCC_N} + cx);
  let w = c >> 5u;
  let word = gwOcc.bits[w >> 2u][w & 3u];
  return f32((word >> (c & 31u)) & 1u);
}

fn gw_occ(p: vec2f) -> f32 {
  if (gwOcc.origin.w < 0.5) { return 0.0; }
  let g = (p - gwOcc.origin.xy) / gwOcc.origin.z - vec2f(0.5);
  let b = floor(g);
  let f = g - b;
  let cx = i32(b.x);
  let cz = i32(b.y);
  let a = mix(gw_occ_cell(cx, cz), gw_occ_cell(cx + 1, cz), f.x);
  let d = mix(gw_occ_cell(cx, cz + 1), gw_occ_cell(cx + 1, cz + 1), f.x);
  return mix(a, d, f.y);
}
`;
