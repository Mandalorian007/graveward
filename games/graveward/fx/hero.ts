/**
 * Nothing fx draws may hide the Warden. Two pieces, both pure:
 *
 * `HeroGuard` is the rule, applied to every glow quad as it is placed: a quad that would sit over
 * the box round the Warden (drawn on top of everything, or standing nearer the camera than he
 * does) is dimmed by how much of the box it would fill. Thin lines and rings pass nearly
 * untouched; a star, a cloud or a plate across him is cut to a fraction.
 *
 * `HeroProbe` is the check, for the tests: it casts a grid of rays through the same box and
 * evaluates the glow shader's shapes on the CPU for every quad they cross, so a test can say what
 * share of the Warden was washed out or blacked out on any frame.
 */
import type { ViewBasis } from './batch';
import {
  HATCH_BARS,
  SECTOR_BOX_PAD,
  SHAPE_BEAM,
  SHAPE_SECTOR,
  SHAPE_SECTOR_BOX,
  SHAPE_WARN_LINE,
  sectorBoxSide,
  WARN_FILL,
  WARN_HATCH,
} from './glow';

/** Half the width and half the height (m) of the box round the Warden, facing the camera. */
export const HERO_HALF_W = 0.6;
export const HERO_HALF_H = 1.15;

/** The least a guarded quad keeps of its alpha. */
const GUARD_FLOOR = 0.12;

/** How much of its quad each glow shape lights (glow.ts shapes, by index), roughly. */
function fillOf(shape: number, k: number, core: number, w: number): number {
  switch (shape) {
    case 0:
      return 0.8;
    case 1:
      return Math.min(1, 2.2 * k);
    case 2:
    case 13:
      // A beam, or a warning's outline drawn as one (glow.ts SHAPE_WARN_LINE).
      return 0.4;
    case 3:
      return 0.5;
    case 4:
      return 0.4;
    case 5:
      return 0.3;
    case 6:
      return Math.min(1, 2.2 * k) * Math.min(1, w / Math.PI);
    case 7:
      return 0.2;
    default:
      // Warnings: the flat underlay fills its area; the lit shape is lines and a faint fill.
      return core < -0.5 ? 1 : 0.16;
  }
}

function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class HeroGuard {
  x = 0;
  y = 0;
  z = 0;
  on = false;
  constructor(readonly basis: ViewBasis) {}

  /** Centre the box on the Warden standing at (x, z), `height` tall. */
  set(x: number, z: number, height: number): void {
    this.x = x;
    this.y = height * 0.5;
    this.z = z;
    this.on = true;
  }

  /**
   * Where a quad lands on the plane through the Warden facing the camera, seen from the eye (so a
   * quad nearer the camera is drawn larger and further out, as the screen shows it). Fills
   * `px`/`py` (its middle's offset from his) and `pw`/`ph` (its half extent); false when it
   * misses the box or stands behind the eye.
   */
  private place(m: Float32Array): boolean {
    const b = this.basis;
    const hd = -((this.x - b.ex) * b.bx + (this.y - b.ey) * b.by + (this.z - b.ez) * b.bz);
    const qd = -((m[3]! - b.ex) * b.bx + (m[7]! - b.ey) * b.by + (m[11]! - b.ez) * b.bz);
    if (qd <= 0.05 || hd <= 0.05) return false;
    const s = hd / qd;
    const qx = m[3]! - b.ex;
    const qy = m[7]! - b.ey;
    const qz = m[11]! - b.ez;
    const hx = this.x - b.ex;
    const hy = this.y - b.ey;
    const hz = this.z - b.ez;
    this.px = (qx * b.rx + qy * b.ry + qz * b.rz) * s - (hx * b.rx + hy * b.ry + hz * b.rz);
    this.py = (qx * b.ux + qy * b.uy + qz * b.uz) * s - (hx * b.ux + hy * b.uy + hz * b.uz);
    const ar = m[0]! * b.rx + m[4]! * b.ry + m[8]! * b.rz;
    const au = m[0]! * b.ux + m[4]! * b.uy + m[8]! * b.uz;
    const cr = m[2]! * b.rx + m[6]! * b.ry + m[10]! * b.rz;
    const cu = m[2]! * b.ux + m[6]! * b.uy + m[10]! * b.uz;
    this.pw = (Math.abs(ar) + Math.abs(cr)) * 0.5 * s;
    this.ph = (Math.abs(au) + Math.abs(cu)) * 0.5 * s;
    this.pa = Math.abs(ar * cu - au * cr) * s * s;
    return (
      this.pw + HERO_HALF_W - Math.abs(this.px) > 0 && this.ph + HERO_HALF_H - Math.abs(this.py) > 0
    );
  }
  private px = 0;
  private py = 0;
  private pw = 0;
  private ph = 0;
  private pa = 0;

  /**
   * Whether a quad drawn over everything should be drawn depth-tested instead: a mark flat on
   * the ground whose quad reaches the Warden. Drawn under him, his body hides the part behind
   * him and the rest of the warning still shows round his feet.
   */
  under(m: Float32Array): boolean {
    if (!this.on) return false;
    if (m[5]! <= 0.9) return false;
    return this.place(m);
  }

  /**
   * What share of its alpha a quad keeps (1 = untouched). `m` is the instance's 3x4 matrix, `prm`
   * its shape params, `onTop` whether its batch ignores depth.
   *
   * Two measures, the larger wins: how much of the box round him the quad would fill (a cloud or
   * a plate across him), and how much of the quad itself lies over him (a short bright link of a
   * chain, a sigil hovering in front of him: small next to him, but solid where it sits).
   */
  keep(m: Float32Array, prm: Float32Array, onTop: boolean): number {
    if (!this.on) return 1;
    if (!this.place(m)) return 1;
    const b = this.basis;
    if (!onTop) {
      // Depth-tested: the ground never covers him, nor does anything standing behind him.
      if (m[5]! > 0.9) return 1;
      const dx = m[3]! - this.x;
      const dy = m[7]! - this.y;
      const dz = m[11]! - this.z;
      if (dx * b.bx + dy * b.by + dz * b.bz < -HERO_HALF_W) return 1;
    }
    const hw = this.pw;
    const hh = this.ph;
    const ox = Math.min(hw + HERO_HALF_W - Math.abs(this.px), 2 * HERO_HALF_W, 2 * hw);
    const oy = Math.min(hh + HERO_HALF_H - Math.abs(this.py), 2 * HERO_HALF_H, 2 * hh);
    const bound = Math.max(4 * hw * hh, 1e-6);
    const solid = Math.min(1, this.pa / bound);
    const lit = fillOf(Math.round(prm[0]!), prm[1]!, prm[2]!, prm[3]!);
    const over = ox * oy;
    const share = (over / (4 * HERO_HALF_W * HERO_HALF_H)) * solid * lit;
    // The quad's own share over him counts once it covers at least a sliver of the box.
    const own = (over / bound) * smooth(0.004, 0.02, share);
    let cut = Math.max(smooth(0.03, 0.3, share), smooth(0.3, 0.7, own));
    // Drawn over everything, a mark of some size that lies largely over him (a Named sigil above
    // one of the dead pressed in front of him) is cut as hard as one that lies wholly over him.
    if (onTop) cut = Math.max(cut, smooth(0.05, 0.15, share) * smooth(0.15, 0.4, own));
    return 1 - (1 - GUARD_FLOOR) * cut;
  }

  /** How much a point light at (x, y, z) may keep: lights are capped where they would bleach him. */
  light(x: number, z: number, radius: number): number {
    if (!this.on) return 1;
    const d = Math.hypot(x - this.x, z - this.z);
    return 0.3 + 0.7 * smooth(0.15 * radius, 0.7 * radius, d);
  }

  /** 0 on the Warden, 1 at `far` metres or more: for effects that shrink as they reach him. */
  away(x: number, z: number, near: number, far: number): number {
    if (!this.on) return 1;
    return smooth(near, far, Math.hypot(x - this.x, z - this.z));
  }
}

const COLS = 5;
const ROWS = 9;
export const PROBE_SAMPLES = COLS * ROWS;

// The glow shader's shapes, on the CPU (see GLOW_WGSL). Returns the shape's alpha at uv (0..1).
function ss(a: number, b: number, v: number): number {
  if (a === b) return v < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function fract(x: number): number {
  return x - Math.floor(x);
}

/** A dashed ring's dash at angle `ang` (rad), of `n` dashes: 1 on a dash, 0 in a gap. */
export function ringDash(ang: number, n: number): number {
  return ss(0.38, 0.5, Math.abs(fract((ang / (Math.PI * 2)) * n) - 0.5) * 2);
}

/** A warning's diagonal bars at (px, py) in -1..1: 1 on a bar, 0 between. */
export function warnHatch(px: number, py: number): number {
  return 1 - ss(0.16, 0.26, Math.abs(fract((px + py) * HATCH_BARS) - 0.5));
}

export function shapeAlpha(
  shape: number,
  k: number,
  core: number,
  w: number,
  u: number,
  v: number,
  /** The hatching's small-screen boost (glow.ts `hatchBoost`); 1 on a laptop. */
  hb = 1,
): number {
  if (shape === SHAPE_WARN_LINE) return shapeAlpha(SHAPE_BEAM, k, core, w, u, v, hb);
  if (shape === SHAPE_SECTOR_BOX) {
    // The quad holds only the sector's box: map back to the whole sector's uv (glow.ts).
    const bx = (u * 2 - 1) * sectorBoxSide(w);
    const by = v * (1 + SECTOR_BOX_PAD) - SECTOR_BOX_PAD;
    return shapeAlpha(SHAPE_SECTOR, k, core, w, bx * 0.5 + 0.5, by * 0.5 + 0.5, hb);
  }
  const px = u * 2 - 1;
  const py = v * 2 - 1;
  const r = Math.hypot(px, py);
  let g = 0;
  switch (shape) {
    case 0:
      g = (1 - ss(1 - Math.max(k, 0.02), 1, r)) * (0.6 + 0.4 * (1 - r));
      break;
    case 1: {
      g = 1 - ss(0, k, Math.abs(r - (1 - k)));
      g *= g;
      if (w > 0.5) g *= ringDash(Math.atan2(px, py), w);
      break;
    }
    case 2: {
      const a = Math.abs(px);
      const ends = Math.max(1 - ss(0.8, 1, Math.abs(py)), w >= 0.5 ? 1 : 0);
      g = Math.exp(-a * a * 5) * ends * (1 - ss(0.85, 1, a));
      break;
    }
    case 3: {
      const a = 0.7;
      const bb = 0.92;
      const d = (Math.abs(px) / a + Math.abs(py) / bb - 1) * ((a * bb) / Math.hypot(a, bb));
      const edge = 1 - ss(0.05, 0.1, Math.abs(d + 0.1));
      const inside = 1 - ss(-0.02, 0.02, d);
      const up = (1 - ss(0.05, 0.09, Math.abs(px))) * (1 - ss(0.4, 0.46, Math.abs(py)));
      const bar = (1 - ss(0.05, 0.09, Math.abs(py - 0.1))) * (1 - ss(0.26, 0.32, Math.abs(px)));
      const halo = Math.exp(-Math.max(d, 0) * 14) * 0.3;
      g = Math.max(edge, up, bar, halo) + inside * 0.3;
      break;
    }
    case 4: {
      const c = -0.45;
      let d = 0;
      let tt = 0;
      if (py < c) d = Math.hypot(px, (py - c) * 1.1) / 0.55;
      else {
        tt = (py - c) / (1 - c);
        d = Math.abs(px) / Math.max(0.55 * (1 - tt * tt * 0.2) * (1 - tt), 0.0005);
      }
      g = (1 - ss(0.45, 1, d)) * (1 - ss(0.75, 1, tt));
      break;
    }
    case 5: {
      const ax = Math.abs(px);
      const ay = Math.abs(py);
      g =
        Math.exp(-ax * 16) * Math.exp(-ay * 2.6) +
        Math.exp(-ay * 16) * Math.exp(-ax * 2.6) +
        Math.exp(-r * r * 10);
      g *= 1 - ss(0.75, 1, r);
      break;
    }
    case 6: {
      const band = 1 - ss(0, k, Math.abs(r - (1 - k)));
      const ang = Math.atan2(px, py);
      const inArc = 1 - ss(w - 0.12, w, Math.abs(ang));
      const lead = Math.min(1, Math.max(0, (ang + w) / Math.max(2 * w, 0.001)));
      g = band * inArc * (0.25 + 0.75 * lead * lead);
      break;
    }
    case 7: {
      const t = Math.min(1, Math.max(0, py * 0.5 + 0.5));
      const cx = Math.sin(t * 5.5 + w) * 0.3 * t;
      const ww = 0.2 + (0.07 - 0.2) * t;
      const thread =
        (1 - ss(ww * 0.4, ww, Math.abs(px - cx))) * ss(0, 0.12, t) * (1 - ss(0.55, 1, t));
      const bead = 1 - ss(0.1, 0.26, Math.hypot(px, py + 0.7));
      g = Math.max(thread * 0.85, bead);
      break;
    }
    case 8: {
      const whole = w >= 3.5 ? 1 : 0;
      const da = w - Math.abs(Math.atan2(px, py));
      const inA = Math.max(whole, ss(0, 0.02, da));
      const inR = 1 - ss(0.985, 1, r);
      const rim = 1 - ss(0, 0.045, Math.abs(r - 0.955));
      const side = (1 - ss(0, 0.04, r * Math.sin(Math.min(1.57, Math.max(0, da))))) * (1 - whole);
      const front =
        (1 - ss(0, 0.05, Math.abs(r - (1 - k)))) * (k >= 0.02 ? 1 : 0) * (1 - ss(0.85, 0.97, k));
      const fill = ss(1 - k - 0.02, 1 - k, r) * (k >= 0.02 ? 1 : 0);
      const line = Math.max(rim, side, front * 0.8);
      const hatch = warnHatch(px, py) * (k >= 0.02 ? 1 : 0);
      g =
        inA *
        inR *
        (core <= -0.5
          ? 1
          : Math.max(line, 0.008 + WARN_FILL * fill + hatch * hb * (0.04 + WARN_HATCH * fill)));
      break;
    }
    case 9: {
      const ax = Math.abs(px);
      const e = 0.14;
      const ev = e * w * 0.5;
      const rim = Math.max(
        ss(1 - e, 1 - e * 0.5, ax),
        ss(1 - ev, 1 - ev * 0.5, v),
        1 - ss(ev * 0.5, ev, v),
      );
      const front =
        (1 - ss(0, e, Math.abs(ax - (1 - k)))) * (k >= 0.02 ? 1 : 0) * (1 - ss(0.85, 0.97, k));
      const fill = ss(1 - k - e * 0.5, 1 - k, ax) * (k >= 0.02 ? 1 : 0);
      const line = Math.max(rim, front * 0.8);
      const ch = Math.abs(fract((v / Math.max(w, 0.01)) * 0.5 + ax * 0.5) - 0.5);
      const chevron = (1 - ss(0.06, 0.1, ch)) * (k >= 0.02 ? 1 : 0);
      g =
        core <= -0.5
          ? 1
          : Math.max(line, 0.008 + WARN_FILL * fill + chevron * hb * (0.04 + WARN_HATCH * fill));
      break;
    }
    case 11: {
      const lw = 0.035 + 0.04 * k;
      const outer = 1 - ss(0, lw, Math.abs(r - 0.93));
      const inner = 1 - ss(0, lw * 0.8, Math.abs(r - 0.62));
      const n = w >= 1 ? w : 6;
      const f = Math.abs(fract((Math.atan2(px, py) / (Math.PI * 2)) * n) - 0.5) * 2;
      const spoke = ss(0.86, 0.94, f) * ss(0.6, 0.64, r) * (1 - ss(0.91, 0.95, r));
      g = Math.max(outer, inner * 0.8, spoke * 0.9);
      break;
    }
    default:
      g = Math.exp(-r * r * 3) * (1 - ss(0.7, 1, r));
  }
  return Math.min(1, Math.max(0, g));
}

/** Light added over a sample past which the Warden's own colours are gone. */
export const WASH = 0.6;
/** Alpha of dark fx over a sample past which he is blacked out. */
export const BLACK = 0.5;

/**
 * The ground round the Warden's feet, for the surround measure: rings of samples on the ground
 * this far out (m). A crowd of our own bright rings here is what lost him in the late night.
 */
const AROUND_R = [0.9, 1.5, 2.1] as const;
const AROUND_N = 16;
export const AROUND_SAMPLES = AROUND_R.length * AROUND_N;

/**
 * The most fx's point lights together may throw on the ground round his feet (the AROUND rings,
 * 0.9 to 2.1 m), as the brightest channel times the `(1 - d/radius)²` falloff at the worst spot.
 * Unguarded, a first chain's light (2.2 x its size) landing beside him threw 3 to 5 there; a
 * candle's own pool throws about 1.
 */
export const FEET_LIGHT = 0.9;

/**
 * Our own marks at the Bell-Eater (D-019's feet budget, for the whole field). In the boss fight
 * the skills, flashes, pools and shards all came at full white, and they, not the boss's
 * warnings, were the loudest thing on screen. While it is up, each of our glow quads may be at
 * most this loud (alpha times its brightest channel, a hot core counting as white; batch.ts
 * `loud`), carry at most this much bloom, and our point lights throw this share of their light.
 * A warning's rim is 0.6 (the toll's wide circle) to 1.4 loud with 0.4 to 1.4 bloom: so a
 * warning is always at least half again as loud as anything of ours (boss-loud.test.ts).
 */
export const BOSS_OWN_LOUD = 0.4;
export const BOSS_OWN_GLOW = 0.4;
export const BOSS_OWN_LIGHT = 0.5;

/**
 * The press (wave 13): late at night our own fx hid the hero inside a crowd, though the dead no
 * longer did. `press` is 0..1 from the risen dead within `PRESS_R` metres of him: nothing below
 * `PRESS_FROM`, full at `PRESS_FULL` (the art lane's deep pocket counts the same way). With it,
 * our own effects within `NEAR_R0` metres of him (fading out by `NEAR_R1`) step back:
 * - each glow quad is held under `PRESS_LOUD / h` loud and `PRESS_GLOW / h` bloom, where `h` is
 *   the press times how near it is (batch.ts `nearH`), so at full press as loud as at the boss;
 * - our particles come `PRESS_PART_CUT` fewer and `PRESS_PART_DIM` dimmer at full press;
 * - our particles in the whole frame are held under `PRESS_PARTS / press` (chain payoffs apart).
 * The dead's warnings, his hurt marks and the shards mending him are never held.
 */
export const PRESS_R = 3.6;
export const PRESS_FROM = 8;
export const PRESS_FULL = 20;
export const NEAR_R0 = 2.5;
export const NEAR_R1 = 3.5;
export const PRESS_LOUD = 0.4;
export const PRESS_GLOW = 0.4;
export const PRESS_PART_CUT = 0.75;
export const PRESS_PART_DIM = 0.55;
export const PRESS_PARTS = 90;

/** The press from the count of the risen dead within `PRESS_R` of the hero (0..1). */
export function pressOf(near: number): number {
  return smooth(PRESS_FROM, PRESS_FULL, near);
}

/** 1 within `NEAR_R0` of the hero, 0 past `NEAR_R1`, smooth between. */
export function nearOf(d: number): number {
  return 1 - smooth(NEAR_R0, NEAR_R1, d);
}

/**
 * The most one point light at (x, y, z) can throw on any spot of the ground round his feet: at the
 * point of the rings nearest it. Per unit of strength, so the caller multiplies by its colour.
 */
export function feetFall(
  x: number,
  y: number,
  z: number,
  radius: number,
  hx: number,
  hz: number,
): number {
  const d = Math.hypot(x - hx, z - hz);
  const lo = AROUND_R[0];
  const hi = AROUND_R[AROUND_R.length - 1];
  const dh = d < lo ? lo - d : d > hi ? d - hi : 0;
  const f = Math.max(0, 1 - Math.hypot(dh, y) / radius);
  return f * f;
}

/** Light on the worst spot of the ground round his feet from a set of point lights (tests). */
export function feetLight(
  points: readonly { position: ArrayLike<number>; color: ArrayLike<number>; radius: number }[],
  hx: number,
  hz: number,
): number {
  let worst = 0;
  for (const r of AROUND_R) {
    for (let k = 0; k < AROUND_N; k++) {
      const a = (k / AROUND_N) * Math.PI * 2;
      const gx = hx + Math.sin(a) * r;
      const gz = hz + Math.cos(a) * r;
      let lit = 0;
      for (const l of points) {
        const dd = Math.hypot(l.position[0]! - gx, l.position[1]!, l.position[2]! - gz);
        const f = Math.max(0, 1 - dd / l.radius);
        lit += Math.max(l.color[0]!, l.color[1]!, l.color[2]!) * f * f;
      }
      worst = Math.max(worst, lit);
    }
  }
  return worst;
}

export class HeroProbe {
  /** Light added over each sample this frame (the brightest channel, after alpha). */
  readonly lit = new Float32Array(PROBE_SAMPLES);
  /** Dark alpha laid over each sample this frame. */
  readonly dim = new Float32Array(PROBE_SAMPLES);
  /**
   * What did it: light summed over the box per glow shape (index = shape, +16 when drawn over
   * everything, +32 when dark). For reading a failure, not for asserting.
   */
  readonly by = new Float32Array(48);
  private readonly sx = new Float32Array(PROBE_SAMPLES);
  private readonly sy = new Float32Array(PROBE_SAMPLES);
  private readonly sz = new Float32Array(PROBE_SAMPLES);
  /**
   * The ground round his feet: light added there by depth-tested glow (the skills' rings, pools
   * and flames), light from glow drawn over everything, and the veil's alpha (a dark pool drawn
   * after the glow, so it dims the first and not the second).
   */
  readonly aroundLit = new Float32Array(AROUND_SAMPLES);
  readonly aroundTop = new Float32Array(AROUND_SAMPLES);
  readonly aroundVeil = new Float32Array(AROUND_SAMPLES);
  /** Light round his feet per glow shape (+16 when drawn over everything), before the veil. */
  readonly aroundBy = new Float32Array(32);
  private readonly gx = new Float32Array(AROUND_SAMPLES);
  private readonly gz = new Float32Array(AROUND_SAMPLES);
  private x = 0;
  private y = 0;
  private z = 0;

  constructor(readonly basis: ViewBasis) {}

  /** Start a frame: the box stands on the Warden at (x, z). Call after the basis is read. */
  begin(x: number, z: number, height: number): void {
    const b = this.basis;
    this.x = x;
    this.y = height * 0.5;
    this.z = z;
    this.lit.fill(0);
    this.dim.fill(0);
    this.by.fill(0);
    let i = 0;
    for (let r = 0; r < ROWS; r++) {
      const v = ((r + 0.5) / ROWS - 0.5) * 2 * HERO_HALF_H;
      for (let c = 0; c < COLS; c++) {
        const u = ((c + 0.5) / COLS - 0.5) * 2 * HERO_HALF_W;
        this.sx[i] = this.x + b.rx * u + b.ux * v;
        this.sy[i] = this.y + b.ry * u + b.uy * v;
        this.sz[i] = this.z + b.rz * u + b.uz * v;
        i++;
      }
    }
    this.aroundLit.fill(0);
    this.aroundTop.fill(0);
    this.aroundVeil.fill(0);
    this.aroundBy.fill(0);
    let j = 0;
    for (const r of AROUND_R) {
      for (let k = 0; k < AROUND_N; k++) {
        const a = ((k + (r === AROUND_R[1] ? 0.5 : 0)) / AROUND_N) * Math.PI * 2;
        this.gx[j] = x + Math.sin(a) * r;
        this.gz[j] = z + Math.cos(a) * r;
        j++;
      }
    }
  }

  /** The same quad at the ground samples round his feet (see `aroundLit`). */
  private addAround(
    m: Float32Array,
    tint: Float32Array,
    prm: Float32Array,
    onTop: boolean,
    dark: boolean,
    veil: boolean,
  ): void {
    if (dark && !veil) return;
    const b = this.basis;
    const ax = m[0]!;
    const ay = m[4]!;
    const az = m[8]!;
    const cx = m[2]!;
    const cy = m[6]!;
    const cz = m[10]!;
    const a2 = ax * ax + ay * ay + az * az;
    const c2 = cx * cx + cy * cy + cz * cz;
    if (a2 < 1e-10 || c2 < 1e-10) return;
    // Quick reject on the ground: the quad cannot reach the samples (2.1 m out, and anything
    // standing up to a few metres tall leans over them in the view).
    const reach = Math.sqrt(a2 + c2) * 0.5 + AROUND_R[AROUND_R.length - 1] + 3;
    const qx = m[3]! - this.x;
    const qz = m[11]! - this.z;
    if (qx * qx + qz * qz > reach * reach) return;
    const alpha = tint[3]!;
    if (alpha <= 0.002) return;
    const bright = Math.max(tint[0]!, tint[1]!, tint[2]!) * alpha;
    const nx = ay * cz - az * cy;
    const ny = az * cx - ax * cz;
    const nz = ax * cy - ay * cx;
    const shape = Math.round(prm[0]!);
    // An enemy's warning is not clutter: it must read wherever he stands.
    if (!veil && shape >= 8) return;
    for (let i = 0; i < AROUND_SAMPLES; i++) {
      const dx = this.gx[i]! - b.ex;
      const dy = -b.ey;
      const dz = this.gz[i]! - b.ez;
      const dn = dx * nx + dy * ny + dz * nz;
      if (Math.abs(dn) < 1e-9) continue;
      const t = ((m[3]! - b.ex) * nx + (m[7]! - b.ey) * ny + (m[11]! - b.ez) * nz) / dn;
      // Depth-tested quads count where they lie on or in front of the ground there.
      if (t <= 0 || (!onTop && t > 1.0005)) continue;
      const hx = b.ex + dx * t - m[3]!;
      const hy = b.ey + dy * t - m[7]!;
      const hz = b.ez + dz * t - m[11]!;
      const u = (hx * ax + hy * ay + hz * az) / a2 + 0.5;
      const v = (hx * cx + hy * cy + hz * cz) / c2 + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const g = shapeAlpha(shape, prm[1]!, prm[2]!, prm[3]!, u, v);
      if (veil) this.aroundVeil[i] = this.aroundVeil[i]! + g * alpha * (1 - this.aroundVeil[i]!);
      else if (onTop) this.aroundTop[i] = this.aroundTop[i]! + g * bright;
      else this.aroundLit[i] = this.aroundLit[i]! + g * bright;
      if (!veil) {
        const slot = (shape & 15) + (onTop ? 16 : 0);
        this.aroundBy[slot] = this.aroundBy[slot]! + (g * bright) / AROUND_SAMPLES;
      }
    }
  }

  /**
   * The mean light our fx leave on the ground round his feet this frame, after the veil: how
   * loud the ring he stands in is. Enemy warnings are left out (they must be loud). Each sample
   * counts at most 2 (past that it is white anyway).
   */
  around(): number {
    let s = 0;
    for (let i = 0; i < AROUND_SAMPLES; i++) {
      const v = this.aroundLit[i]! * (1 - this.aroundVeil[i]!) + this.aroundTop[i]!;
      s += Math.min(2, v);
    }
    return s / AROUND_SAMPLES;
  }

  /**
   * One glow quad, as drawn (after the guard). `dark` quads are alpha-blended, the rest add;
   * `veil` marks the dark pool drawn after the glow under the hero.
   */
  add(
    m: Float32Array,
    tint: Float32Array,
    prm: Float32Array,
    onTop: boolean,
    dark: boolean,
    veil = false,
  ): void {
    this.addAround(m, tint, prm, onTop, dark, veil);
    const b = this.basis;
    const ax = m[0]!;
    const ay = m[4]!;
    const az = m[8]!;
    const cx = m[2]!;
    const cy = m[6]!;
    const cz = m[10]!;
    const a2 = ax * ax + ay * ay + az * az;
    const c2 = cx * cx + cy * cy + cz * cz;
    if (a2 < 1e-10 || c2 < 1e-10) return;
    // Quick reject: the quad's middle is further from the box's than both could reach.
    const reach = Math.sqrt(a2 + c2) * 0.5 + HERO_HALF_H + HERO_HALF_W;
    const qx = m[3]! - this.x;
    const qy = m[7]! - this.y;
    const qz = m[11]! - this.z;
    const across = qx * b.rx + qy * b.ry + qz * b.rz;
    const up = qx * b.ux + qy * b.uy + qz * b.uz;
    if (across * across + up * up > reach * reach) return;
    const nx = ay * cz - az * cy;
    const ny = az * cx - ax * cz;
    const nz = ax * cy - ay * cx;
    const bright = Math.max(tint[0]!, tint[1]!, tint[2]!) * tint[3]!;
    const alpha = tint[3]!;
    if (alpha <= 0.002) return;
    const shape = Math.round(prm[0]!);
    for (let i = 0; i < PROBE_SAMPLES; i++) {
      const dx = this.sx[i]! - b.ex;
      const dy = this.sy[i]! - b.ey;
      const dz = this.sz[i]! - b.ez;
      const dn = dx * nx + dy * ny + dz * nz;
      if (Math.abs(dn) < 1e-9) continue;
      const t = ((m[3]! - b.ex) * nx + (m[7]! - b.ey) * ny + (m[11]! - b.ez) * nz) / dn;
      // Depth-tested quads count only where they pass in front of him.
      if (t <= 0 || (!onTop && t > 0.997)) continue;
      const hx = b.ex + dx * t - m[3]!;
      const hy = b.ey + dy * t - m[7]!;
      const hz = b.ez + dz * t - m[11]!;
      const u = (hx * ax + hy * ay + hz * az) / a2 + 0.5;
      const v = (hx * cx + hy * cy + hz * cz) / c2 + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const g = shapeAlpha(shape, prm[1]!, prm[2]!, prm[3]!, u, v);
      if (dark) this.dim[i] = this.dim[i]! + g * alpha * (1 - this.dim[i]!);
      else this.lit[i] = this.lit[i]! + g * bright;
      const slot = (shape & 15) + (dark ? 32 : onTop ? 16 : 0);
      this.by[slot] = this.by[slot]! + g * (dark ? alpha : bright);
    }
  }

  /** The share of the box washed out or blacked out this frame, 0..1. */
  share(): number {
    let n = 0;
    for (let i = 0; i < PROBE_SAMPLES; i++) {
      if (this.lit[i]! > WASH || this.dim[i]! > BLACK) n++;
    }
    return n / PROBE_SAMPLES;
  }

  /** The mean light added over the box. */
  mean(): number {
    let s = 0;
    for (let i = 0; i < PROBE_SAMPLES; i++) s += this.lit[i]!;
    return s / PROBE_SAMPLES;
  }
}
