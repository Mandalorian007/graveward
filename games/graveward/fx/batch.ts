/**
 * Instance-list wrappers that place fx instances without allocating: a glow batch (unit quads
 * shaped by the glow shader: on the ground, facing the camera, or stretched as beams) and a solid
 * batch (a mesh turned by yaw, pitch and roll). One list, one draw, per batch.
 */
import type {
  Camera,
  Frame,
  InstanceList,
  InstanceParams,
  Material,
  Mesh,
  Renderer,
} from '@thunderclap-engine/engine/render';
import { SECTOR_BOX_PAD, SHAPE_SECTOR, SHAPE_SECTOR_BOX, sectorBoxSide } from './glow';
import type { HeroGuard, HeroProbe } from './hero';

/** The camera's right, up and back vectors (world), refreshed once per frame. */
export interface ViewBasis {
  rx: number;
  ry: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
  bx: number;
  by: number;
  bz: number;
  /** Camera position. */
  ex: number;
  ey: number;
  ez: number;
  /** Projection scale across and up (`projection[0]`, `projection[5]`), for the cost estimate. */
  px: number;
  py: number;
}

export function createBasis(): ViewBasis {
  return {
    rx: 1,
    ry: 0,
    rz: 0,
    ux: 0,
    uy: 1,
    uz: 0,
    bx: 0,
    by: 0,
    bz: 1,
    ex: 0,
    ey: 10,
    ez: 10,
    px: 1,
    py: 1,
  };
}

export function readBasis(camera: Camera, out: ViewBasis): void {
  const v = camera.view;
  out.rx = v[0]!;
  out.ry = v[4]!;
  out.rz = v[8]!;
  out.ux = v[1]!;
  out.uy = v[5]!;
  out.uz = v[9]!;
  out.bx = v[2]!;
  out.by = v[6]!;
  out.bz = v[10]!;
  const p = camera.position;
  out.ex = p[0]!;
  out.ey = p[1]!;
  out.ez = p[2]!;
  const pr = camera.projection;
  out.px = pr[0]!;
  out.py = pr[5]!;
}

class BatchBase {
  readonly list: InstanceList;
  readonly cap: number;
  /**
   * A soft ceiling below `cap` (wave 13): fx sets it while it draws what may be dropped (the tier
   * marks and flashes), so the warnings drawn after them always find room. Infinity = none.
   */
  limit = Number.POSITIVE_INFINITY;
  protected readonly m = new Float32Array(12);
  protected readonly tint = new Float32Array(4);
  protected readonly prm = new Float32Array(4);
  protected readonly ip: InstanceParams;
  /** Instances written this frame. */
  n = 0;
  /** Instances dropped this frame for lack of room (a test reads it). */
  dropped = 0;
  /**
   * Screens of fragments this batch's quads shade this frame (1 = every pixel once), summed when
   * `measure` holds the frame's basis. A ring shades its whole quad, so this counts the quad.
   */
  cover = 0;
  measure: ViewBasis | null = null;
  /** Frames left in which an empty batch still draws, so its pipeline compiles at the start. */
  private warm = 4;
  /** Dims any glow quad that would sit over the Warden (hero.ts). Glow batches only. */
  guard: HeroGuard | null = null;
  /** Tests only: told every glow quad as drawn, to measure what covers the Warden. */
  probe: HeroProbe | null = null;
  /** This batch ignores depth (it draws over everything). */
  onTop = false;
  /**
   * Where a ground mark of this (on-top) batch goes when it reaches the Warden: a depth-tested
   * batch of the same blend, so he stands over it rather than under it (hero.ts `under`).
   */
  under: BatchBase | null = null;
  /** This batch is alpha-blended (it darkens), not additive. */
  darkens = false;
  /** This batch is the dark pool under the hero, drawn after the glow (the probe reads it). */
  veil = false;
  /**
   * A ceiling on how loud one of this batch's quads may be: its alpha times its brightest
   * channel, where a hot core (`params.z` > 0) counts as at least white. A louder quad is drawn
   * quieter, alpha and bloom alike, its colour and shape unchanged. Infinity (the default) lets
   * everything through. Additive glow batches only: fx sets it at the Bell-Eater round our own
   * marks, so the warnings stay the brightest thing on the ground (fx/hero.ts `BOSS_OWN_LOUD`).
   */
  loud = Number.POSITIVE_INFINITY;
  /** The same for bloom: the most `emissive` one quad may carry. */
  loudGlow = Number.POSITIVE_INFINITY;
  /**
   * The press ceiling (wave 13, hero.ts `PRESS_LOUD`): in a thick crowd our own quads near the
   * hero are held under `nearLoud / (nearH * w)`, where `w` is 1 within `nearR0` metres of
   * (`nearX`, `nearZ`) and 0 past `nearR1`. `nearH` 0 (the default) lets everything through.
   * Bloom is held under `nearGlow / (nearH * w)` the same way. Additive glow batches only.
   */
  nearH = 0;
  nearX = 0;
  nearZ = 0;
  nearR0 = 2.5;
  nearR1 = 3.5;
  nearLoud = 1;
  nearGlow = 1;

  /** How loud the next quad is (see `loud`). */
  loudness(): number {
    const t = this.tint;
    const mx = Math.max(t[0]!, t[1]!, t[2]!);
    return t[3]! * (this.prm[2]! > 0 ? Math.max(1, mx) : mx);
  }

  constructor(renderer: Renderer, mesh: Mesh, material: Material, cap: number, shadow: boolean) {
    this.cap = cap;
    this.list = renderer.createInstanceList(mesh, material, cap);
    // The cull sphere would be recomputed from every instance; fx is always near the camera.
    this.list.setBounds({ center: [0, 0, 0], radius: Number.POSITIVE_INFINITY });
    this.ip = {
      tint: this.tint,
      params: this.prm,
      emissive: 0,
      castShadow: shadow,
      receiveShadow: shadow,
    };
  }

  begin(): void {
    this.list.clear();
    this.n = 0;
    this.dropped = 0;
    this.cover = 0;
  }

  /** Colour (linear RGB, HDR ok), alpha, and bloom strength for the next instance. */
  color(r: number, g: number, b: number, a: number, emissive: number): this {
    this.tint[0] = r;
    this.tint[1] = g;
    this.tint[2] = b;
    this.tint[3] = a;
    this.ip.emissive = emissive;
    return this;
  }

  /** Colour from a linear RGBA array, scaled. */
  rgb(c: ArrayLike<number>, scale: number, a: number, emissive: number): this {
    return this.color(c[0]! * scale, c[1]! * scale, c[2]! * scale, a, emissive);
  }

  protected push(): void {
    if (this.n >= this.cap || this.n >= this.limit) {
      this.dropped++;
      return;
    }
    const g = this.guard;
    const u = this.under;
    if (u !== null && g?.under(this.m)) {
      u.m.set(this.m);
      u.tint.set(this.tint);
      u.prm.set(this.prm);
      u.ip.emissive = this.ip.emissive;
      u.push();
      return;
    }
    let keep = g === null ? 1 : g.keep(this.m, this.prm, this.onTop);
    const e0 = this.ip.emissive ?? 0;
    let bloom = 1;
    if (this.loud !== Number.POSITIVE_INFINITY) {
      const l = this.loudness() * keep;
      if (l > this.loud) keep *= this.loud / l;
      const e = e0 * keep;
      if (e > this.loudGlow) bloom = this.loudGlow / e;
    }
    if (this.nearH > 0) {
      const dx = this.m[3]! - this.nearX;
      const dz = this.m[11]! - this.nearZ;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < this.nearR1) {
        const r0 = this.nearR0;
        const t = d <= r0 ? 0 : (d - r0) / (this.nearR1 - r0);
        const h = this.nearH * (1 - t * t * (3 - 2 * t));
        if (h > 1e-3) {
          const l = this.loudness() * keep;
          const cap = this.nearLoud / h;
          if (l > cap) keep *= cap / l;
          const e = e0 * keep * bloom;
          const gcap = this.nearGlow / h;
          if (e > gcap) bloom *= gcap / e;
        }
      }
    }
    if (keep < 1 || bloom < 1) {
      const a = this.tint[3]!;
      const e = e0;
      this.tint[3] = a * keep;
      this.ip.emissive = e * keep * bloom;
      this.list.set(this.n, this.m, this.ip);
      if (this.probe !== null) {
        this.probe.add(this.m, this.tint, this.prm, this.onTop, this.darkens, this.veil);
      }
      this.tint[3] = a;
      this.ip.emissive = e;
    } else {
      this.list.set(this.n, this.m, this.ip);
      if (this.probe !== null) {
        this.probe.add(this.m, this.tint, this.prm, this.onTop, this.darkens, this.veil);
      }
    }
    this.n++;
    const b = this.measure;
    if (b !== null) {
      // The quad's two edges in view space, over its depth squared: its share of the screen.
      const m = this.m;
      const depth = -((m[3]! - b.ex) * b.bx + (m[7]! - b.ey) * b.by + (m[11]! - b.ez) * b.bz);
      // Only quads whose middle is in (or just off) the view: one beside the camera would
      // otherwise count as a whole screen.
      const ox = m[3]! - b.ex;
      const oy = m[7]! - b.ey;
      const oz = m[11]! - b.ez;
      const nx = (ox * b.rx + oy * b.ry + oz * b.rz) * b.px;
      const ny = (ox * b.ux + oy * b.uy + oz * b.uz) * b.py;
      if (depth > 0.5 && Math.abs(nx) < depth * 1.2 && Math.abs(ny) < depth * 1.2) {
        const ar = m[0]! * b.rx + m[4]! * b.ry + m[8]! * b.rz;
        const au = m[0]! * b.ux + m[4]! * b.uy + m[8]! * b.uz;
        const cr = m[2]! * b.rx + m[6]! * b.ry + m[10]! * b.rz;
        const cu = m[2]! * b.ux + m[6]! * b.uy + m[10]! * b.uz;
        const share = (Math.abs(ar * cu - au * cr) * b.px * b.py) / (4 * depth * depth);
        this.cover += Math.min(share, 1);
      }
    }
  }

  draw(frame: Frame): void {
    if (this.n > 0) frame.list(this.list);
    else if (this.warm > 0) {
      // One instance of no size: the pipeline is built now, not on the frame of the first cast.
      this.m.fill(0);
      this.list.set(0, this.m, this.ip);
      frame.list(this.list);
    }
    if (this.warm > 0) this.warm--;
  }

  dispose(): void {
    this.list.destroy();
  }
}

/** Unit-quad glow shapes (see glow.ts). */
export class GlowBatch extends BatchBase {
  constructor(renderer: Renderer, quad: Mesh, material: Material, cap: number) {
    super(renderer, quad, material, cap, false);
  }

  /** Shape and its knobs for the next instance (glow.ts SHAPE_*). */
  shape(kind: number, k = 0.3, core = 0, w = 0): this {
    this.prm[0] = kind;
    this.prm[1] = k;
    this.prm[2] = core;
    this.prm[3] = w;
    return this;
  }

  /** Flat on the ground (xz), radius `rx` across and `rz` along, turned by `yaw`. */
  ground(x: number, y: number, z: number, rx: number, rz: number, yaw: number): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const m = this.m;
    const sx = rx * 2;
    const sz = rz * 2;
    m[0] = c * sx;
    m[1] = 0;
    m[2] = s * sz;
    m[3] = x;
    m[4] = 0;
    m[5] = 1;
    m[6] = 0;
    m[7] = y;
    m[8] = -s * sx;
    m[9] = 0;
    m[10] = c * sz;
    m[11] = z;
    this.push();
  }

  /** A ground strip from (ax, az) to (bx, bz), `halfWidth` across; v runs from a to b. */
  strip(ax: number, az: number, bx: number, bz: number, y: number, halfWidth: number): void {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1e-4;
    const px = (-dz / len) * halfWidth * 2;
    const pz = (dx / len) * halfWidth * 2;
    const m = this.m;
    m[0] = px;
    m[1] = 0;
    m[2] = dx;
    m[3] = (ax + bx) * 0.5;
    m[4] = 0;
    m[5] = 1;
    m[6] = 0;
    m[7] = y;
    m[8] = pz;
    m[9] = 0;
    m[10] = dz;
    m[11] = (az + bz) * 0.5;
    this.push();
  }

  /**
   * A circle on the ground drawn as a line: short strips end to end (set a hard-ended
   * `SHAPE_BEAM` first). A ring quad shades the whole square it sits in; this shades only the
   * line, so a wide ring costs a tenth of the fragments. `halfWidth` is the strip's half width
   * (the visible line is about a third of it). `dash` draws every other strip.
   */
  ringLine(x: number, y: number, z: number, r: number, halfWidth: number, dash = false): void {
    const n = r < 3 ? 24 : r < 6 ? 32 : 44;
    const step = (Math.PI * 2) / n;
    // Corners sit a little outside the circle so the line's middle follows it.
    const rr = r / Math.cos(step * 0.5);
    let px = x + rr;
    let pz = z;
    for (let i = 1; i <= n; i++) {
      const a = i * step;
      const qx = x + Math.cos(a) * rr;
      const qz = z + Math.sin(a) * rr;
      // Dashed: every other strip, so the line is broken (the hero's own; see `ring` in fx).
      if (!dash || (i & 1) === 1) this.strip(px, pz, qx, qz, y, halfWidth);
      px = qx;
      pz = qz;
    }
  }

  /**
   * A warning sector at (x, z), radius `r`, facing `yaw` (forward is (sin yaw, cos yaw)), of
   * half-angle `half`, in this batch's colour with shape knobs `k` and `core`. Under 90° it goes
   * on a quad that holds only the sector (`SHAPE_SECTOR_BOX`), so the empty corners of the whole
   * 2r square are never shaded; wider, it is the whole square (`SHAPE_SECTOR`).
   */
  sector(
    x: number,
    y: number,
    z: number,
    r: number,
    yaw: number,
    half: number,
    k: number,
    core: number,
  ): void {
    if (half >= Math.PI / 2 - 0.05) {
      this.shape(SHAPE_SECTOR, k, core, half);
      this.ground(x, y, z, r, r, yaw);
      return;
    }
    this.shape(SHAPE_SECTOR_BOX, k, core, half);
    // Along +v the box runs from -PAD to 1 (in r): its middle is (1 - PAD) / 2 ahead.
    const mid = ((1 - SECTOR_BOX_PAD) / 2) * r;
    this.ground(
      x + Math.sin(yaw) * mid,
      y,
      z + Math.cos(yaw) * mid,
      sectorBoxSide(half) * r,
      ((1 + SECTOR_BOX_PAD) / 2) * r,
      yaw,
    );
  }

  /**
   * A sector's outline drawn as lines (set `SHAPE_WARN_LINE` first): its rim arc at
   * `r`, and its two straight sides from (x, z) out to `side` (pass 0 for none). Like
   * `ringLine`, it shades only the lines, not the whole square the sector sits in.
   */
  sectorLine(
    x: number,
    y: number,
    z: number,
    r: number,
    side: number,
    yaw: number,
    half: number,
    halfWidth: number,
  ): void {
    // Chords on the circle: at a sixth of a radian or less the sag is under 0.4% of r.
    const n = Math.max(3, Math.ceil((2 * half) / 0.17));
    const step = (2 * half) / n;
    let px = x + Math.sin(yaw - half) * r;
    let pz = z + Math.cos(yaw - half) * r;
    for (let i = 1; i <= n; i++) {
      const a = yaw - half + i * step;
      const qx = x + Math.sin(a) * r;
      const qz = z + Math.cos(a) * r;
      this.strip(px, pz, qx, qz, y, halfWidth);
      px = qx;
      pz = qz;
    }
    if (side > 0) {
      this.strip(
        x,
        z,
        x + Math.sin(yaw - half) * side,
        z + Math.cos(yaw - half) * side,
        y,
        halfWidth,
      );
      this.strip(
        x,
        z,
        x + Math.sin(yaw + half) * side,
        z + Math.cos(yaw + half) * side,
        y,
        halfWidth,
      );
    }
  }

  /** Facing the camera, centred on (x, y, z), `w` wide and `h` tall (v up), rolled by `roll`. */
  bill(b: ViewBasis, x: number, y: number, z: number, w: number, h: number, roll = 0): void {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    // Rolled right and up.
    const rx = b.rx * c + b.ux * s;
    const ry = b.ry * c + b.uy * s;
    const rz = b.rz * c + b.uz * s;
    const ux = b.ux * c - b.rx * s;
    const uy = b.uy * c - b.ry * s;
    const uz = b.uz * c - b.rz * s;
    const m = this.m;
    m[0] = rx * w;
    m[1] = b.bx;
    m[2] = ux * h;
    m[3] = x;
    m[4] = ry * w;
    m[5] = b.by;
    m[6] = uy * h;
    m[7] = y;
    m[8] = rz * w;
    m[9] = b.bz;
    m[10] = uz * h;
    m[11] = z;
    this.push();
  }

  /**
   * Upright and turned to face the camera about y only (flames, wisps, pillars): the base at
   * (x, y, z), `w` wide and `h` tall.
   */
  upright(b: ViewBasis, x: number, y: number, z: number, w: number, h: number): void {
    let fx = b.ex - x;
    let fz = b.ez - z;
    const l = Math.hypot(fx, fz) || 1;
    fx /= l;
    fz /= l;
    const m = this.m;
    // right = up × toward-camera (flat)
    m[0] = fz * w;
    m[1] = fx;
    m[2] = 0;
    m[3] = x;
    m[4] = 0;
    m[5] = 0;
    m[6] = h;
    m[7] = y + h * 0.5;
    m[8] = -fx * w;
    m[9] = fz;
    m[10] = 0;
    m[11] = z;
    this.push();
  }

  /** A beam from a to b, `width` across, turned to face the camera. */
  beam(
    b: ViewBasis,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    width: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const cx = (ax + bx) * 0.5;
    const cy = (ay + by) * 0.5;
    const cz = (az + bz) * 0.5;
    // Across = along × toward-camera.
    const tx = b.ex - cx;
    const ty = b.ey - cy;
    const tz = b.ez - cz;
    let px = dy * tz - dz * ty;
    let py = dz * tx - dx * tz;
    let pz = dx * ty - dy * tx;
    const pl = Math.hypot(px, py, pz) || 1;
    px = (px / pl) * width;
    py = (py / pl) * width;
    pz = (pz / pl) * width;
    const m = this.m;
    m[0] = px;
    m[1] = tx * 0.01;
    m[2] = dx;
    m[3] = cx;
    m[4] = py;
    m[5] = ty * 0.01;
    m[6] = dy;
    m[7] = cy;
    m[8] = pz;
    m[9] = tz * 0.01;
    m[10] = dz;
    m[11] = cz;
    this.push();
  }
}

/** A solid mesh placed by position, yaw, pitch, roll and scale. */
export class SolidBatch extends BatchBase {
  constructor(renderer: Renderer, mesh: Mesh, material: Material, cap: number, shadow = true) {
    super(renderer, mesh, material, cap, shadow);
  }

  /**
   * Place at (x, y, z), turned by Ry(yaw) · Rx(pitch) · Rz(roll), scaled (sx, sy, sz).
   * Positive pitch tips +z down.
   */
  put(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    roll: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    const cy = Math.cos(yaw);
    const sy_ = Math.sin(yaw);
    const cx = Math.cos(pitch);
    const sx_ = Math.sin(pitch);
    const cz = Math.cos(roll);
    const sz_ = Math.sin(roll);
    // Ry * Rx, Rx = [[1,0,0],[0,cx,-sx],[0,sx,cx]]: +pitch tips +z down.
    const a0 = cy;
    const a1 = sy_ * sx_;
    const a2 = sy_ * cx;
    const a3 = 0;
    const a4 = cx;
    const a5 = -sx_;
    const a6 = -sy_;
    const a7 = cy * sx_;
    const a8 = cy * cx;
    const m = this.m;
    m[0] = (a0 * cz + a1 * sz_) * sx;
    m[1] = (-a0 * sz_ + a1 * cz) * sy;
    m[2] = a2 * sz;
    m[3] = x;
    m[4] = (a3 * cz + a4 * sz_) * sx;
    m[5] = (-a3 * sz_ + a4 * cz) * sy;
    m[6] = a5 * sz;
    m[7] = y;
    m[8] = (a6 * cz + a7 * sz_) * sx;
    m[9] = (-a6 * sz_ + a7 * cz) * sy;
    m[10] = a8 * sz;
    m[11] = z;
    this.push();
  }
}
