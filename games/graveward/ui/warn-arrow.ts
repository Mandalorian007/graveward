/**
 * The boss warning arrow: when the Bell-Eater winds up a charge or a toll from somewhere the
 * screen does not show (an upright phone is narrow), a mark at the edge of the play area points
 * at it and names the attack, in the warnings' own look: ash-white on soot with a hot rim, never
 * a state hue, never gold, and louder than the quiet bone pointer to places (`pointer.ts`).
 *
 * The camera already turns to fit a windup on a phone (`frameWarning`, scenes/framing.ts); this is
 * for when it cannot fit. A Bell-Eater whose feet are under the boss plate or past the side edge
 * counts as unseen.
 *
 * `placeWarn` is pure and allocates nothing; `createWarnArrow` owns the DOM and writes it only
 * when something changed.
 */
import { ATTACK_WORDS } from '../content/codex';
import type { HudBands } from './bands';
import { el } from './dom';

/** Inset of the mark from the side edges and the top and bottom bands, fractions of the frame. */
export const WARN_INSET_X = 0.08;
export const WARN_INSET_Y = 0.04;
/** The Bell-Eater counts as seen inside this far from the side edges (its body is wide). */
export const WARN_SEEN_X = 0.05;
/** Extra margin a shown mark needs before it hides: no flicker at the edge. */
const HYSTERESIS = 0.03;

export interface WarnPlace {
  show: boolean;
  /** Where the mark sits, 0..1 from the left and from the top. */
  x01: number;
  y01: number;
  /** Radians on screen, 0 = right, clockwise (y down). */
  angle: number;
}

function sx(m: ArrayLike<number>, x: number, z: number, w: number): number {
  return (((m[0] ?? 0) * x + (m[8] ?? 0) * z + (m[12] ?? 0)) / w) * 0.5 + 0.5;
}
function sy(m: ArrayLike<number>, x: number, z: number, w: number): number {
  return 0.5 - (((m[1] ?? 0) * x + (m[9] ?? 0) * z + (m[13] ?? 0)) / w) * 0.5;
}
function sw(m: ArrayLike<number>, x: number, z: number): number {
  return (m[3] ?? 0) * x + (m[11] ?? 0) * z + (m[15] ?? 0);
}

/**
 * Where the mark goes for an attack from (tx, tz) with the warden at (hx, hz), through the
 * camera's view-projection `m` (column-major) on a frame `aspect` wide for its height. `shown`
 * is whether the mark is up now. Fills `out` and returns it.
 */
export function placeWarn(
  out: WarnPlace,
  m: ArrayLike<number>,
  aspect: number,
  hx: number,
  hz: number,
  tx: number,
  tz: number,
  bands: HudBands,
  shown: boolean,
): WarnPlace {
  out.show = false;
  const pad = shown ? HYSTERESIS : 0;
  const tw = sw(m, tx, tz);
  if (tw > 1e-6) {
    const x = sx(m, tx, tz, tw);
    const y = sy(m, tx, tz, tw);
    if (x > WARN_SEEN_X + pad && x < 1 - WARN_SEEN_X - pad && y > bands.top + pad && y < 1 - pad)
      return out;
  }
  const hw = sw(m, hx, hz);
  if (hw <= 1e-6) return out;
  const hsx = sx(m, hx, hz, hw);
  const hsy = sy(m, hx, hz, hw);
  // The way the attack comes, as it looks on screen: the warden, and a step toward it.
  const dx = tx - hx;
  const dz = tz - hz;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return out;
  const px = hx + (dx / d) * 2;
  const pz = hz + (dz / d) * 2;
  const pw = sw(m, px, pz);
  if (pw <= 1e-6) return out;
  const ux = sx(m, px, pz, pw) - hsx;
  const uy = sy(m, px, pz, pw) - hsy;
  if (Math.abs(ux) + Math.abs(uy) < 1e-9) return out;
  out.angle = Math.atan2(uy, ux * (aspect > 0 ? aspect : 1));
  const left = WARN_INSET_X;
  const right = 1 - WARN_INSET_X;
  const top = bands.top + WARN_INSET_Y;
  const bottom = bands.bottom - WARN_INSET_Y;
  const ox = hsx < left ? left : hsx > right ? right : hsx;
  const oy = hsy < top ? top : hsy > bottom ? bottom : hsy;
  let t = Number.POSITIVE_INFINITY;
  if (ux > 1e-9) t = Math.min(t, (right - ox) / ux);
  else if (ux < -1e-9) t = Math.min(t, (left - ox) / ux);
  if (uy > 1e-9) t = Math.min(t, (bottom - oy) / uy);
  else if (uy < -1e-9) t = Math.min(t, (top - oy) / uy);
  if (!Number.isFinite(t)) return out;
  out.x01 = Math.min(right, Math.max(left, ox + ux * t));
  out.y01 = Math.min(bottom, Math.max(top, oy + uy * t));
  out.show = true;
  return out;
}

/** The attacks the mark points at, and what it calls them. */
const WARN_WORDS: Readonly<Record<string, string>> = {
  charge: ATTACK_WORDS.charge.short,
  toll: ATTACK_WORDS.toll.short,
};

export interface WarnArrow {
  readonly root: HTMLElement;
  /**
   * Call each frame. `kind` is the Bell-Eater's warning being wound up ('' for none); the mark
   * points from the warden (hx, hz) to the Bell-Eater (tx, tz).
   */
  update(
    kind: string,
    m: ArrayLike<number>,
    hx: number,
    hz: number,
    tx: number,
    tz: number,
    bands: HudBands,
  ): void;
}

export function createWarnArrow(doc: Document): WarnArrow {
  const root = el(doc, 'div', 'gw-warnarrow');
  root.setAttribute('aria-hidden', 'true');
  const arrow = el(doc, 'i', 'gw-warnarrow-arrow');
  const name = el(doc, 'span', 'gw-warnarrow-name');
  root.append(arrow, name);
  root.hidden = true;
  const win = doc.defaultView;
  const place: WarnPlace = { show: false, x01: 0, y01: 0, angle: 0 };
  let shown = false;
  let px = -1;
  let py = -1;
  let deg = 1e9;
  let label = '';
  let side = '';
  return {
    root,
    update(kind, m, hx, hz, tx, tz, bands) {
      const words = WARN_WORDS[kind];
      if (words) {
        const w = win?.innerWidth ?? 0;
        const h = win?.innerHeight ?? 0;
        placeWarn(place, m, h > 0 ? w / h : 16 / 9, hx, hz, tx, tz, bands, shown);
      } else {
        place.show = false;
      }
      if (place.show !== shown) {
        shown = place.show;
        root.hidden = !shown;
      }
      if (!shown || !words) return;
      const x = Math.round(place.x01 * 1000);
      const y = Math.round(place.y01 * 1000);
      if (x !== px || y !== py) {
        px = x;
        py = y;
        // A composited move in the HUD's size-container units: no layout (style.ts `.gw-hud`).
        root.style.transform = `translate(${x / 10}cqw, ${y / 10}cqh)`;
      }
      const d = Math.round((place.angle * 180) / Math.PI);
      if (d !== deg) {
        deg = d;
        arrow.style.transform = `rotate(${d}deg)`;
      }
      const s = place.x01 > 0.5 ? 'right' : 'left';
      if (s !== side) {
        side = s;
        root.dataset.side = s;
      }
      if (words !== label) {
        label = words;
        name.textContent = words;
      }
    },
  };
}
