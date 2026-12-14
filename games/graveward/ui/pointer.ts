/**
 * The off-screen pointer: one quiet mark at the edge of the play area that says which way the
 * nearest thing worth walking to lies, and how far. The yard is too large to find a shrine by
 * wandering.
 *
 * It reads a list of objectives (see docs/workstreams/ui.md "Proposed field"): today that is
 * `RunView.shrines` that are ready; when the map lane adds `RunView.objectives` it is read in
 * its place. The mark is bone on dark iron: never a state hue, never gold. It keeps out of
 * the top, bottom and toast bands (`bands.ts`) and clear of the chain name.
 *
 * `placePointer` is pure and allocates nothing; `createPointer` owns the DOM and writes it only
 * when something changed, a few times a second.
 */
import type { HudBands } from './bands';
import { el } from './dom';

/** One thing worth walking to. `RunView.shrines` entries fit as they are. */
export interface HudObjective {
  readonly x: number;
  readonly z: number;
  /** What it is: a shrine's kind today (`font`, `pyre`, `storm`), or the map lane's kinds. */
  readonly kind: string;
  /** 0..1; under 1 it is spent and not pointed at. Absent means ready. */
  readonly ready01?: number;
  /** A short name to show. Absent: the kind's name from `OBJECTIVE_NAME`, else the kind. */
  readonly label?: string;
}

/** The fields of `RunView` the pointer reads. `objectives` is the proposed one. */
export interface PointerView {
  readonly hero?: { readonly x: number; readonly z: number };
  readonly shrines?: readonly HudObjective[];
  readonly objectives?: readonly HudObjective[];
}

/** Plain names for the kinds known today. */
export const OBJECTIVE_NAME: Readonly<Record<string, string>> = {
  font: 'Font',
  pyre: 'Pyre',
  storm: 'Storm shrine',
  reliquary: 'Reliquary',
  bell: 'Bell',
  gate: 'Gate',
};

/** Inset of the mark from the left, right and bottom edges, as a fraction of the frame. */
export const POINTER_INSET_X = 0.06;
export const POINTER_INSET_Y = 0.07;
/** Half the width kept clear for the small chain name, under the top band. */
export const POINTER_TAG_HALF = 0.14;
/** Nothing nearer than this (metres) is pointed at: you are there. */
export const POINTER_MIN_DIST = 6;
/** Extra margin (fraction of the frame) a shown mark needs before it hides: no flicker at the edge. */
const HYSTERESIS = 0.04;

export interface PointerPlace {
  show: boolean;
  /** Where the mark sits, 0..1 from the left and from the top. */
  x01: number;
  y01: number;
  /** Radians on screen, 0 = right, clockwise (y down). */
  angle: number;
  /** Metres from the hero. */
  dist: number;
  /** True when the mark sits where the one-off banner line is written. */
  banner: boolean;
}

/** The nearest ready objective to the hero, or null. Allocates nothing. */
export function nearestObjective(
  list: readonly HudObjective[],
  hx: number,
  hz: number,
): HudObjective | null {
  let best: HudObjective | null = null;
  let bd = Number.POSITIVE_INFINITY;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (!o || (o.ready01 !== undefined && o.ready01 < 1)) continue;
    const d = (o.x - hx) * (o.x - hx) + (o.z - hz) * (o.z - hz);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

/**
 * Where the mark goes for a target at (tx, tz) seen from the hero at (hx, hz), through the
 * camera's view-projection `m` (column-major) on a frame `aspect` wide for its height.
 * `shown` is whether the mark is up now (for hysteresis). Fills `out` and returns it.
 */
export function placePointer(
  out: PointerPlace,
  m: ArrayLike<number>,
  aspect: number,
  hx: number,
  hz: number,
  tx: number,
  tz: number,
  bands: HudBands,
  shown: boolean,
): PointerPlace {
  const dx = tx - hx;
  const dz = tz - hz;
  const dist = Math.hypot(dx, dz);
  out.dist = dist;
  out.show = false;
  out.banner = false;
  if (dist < POINTER_MIN_DIST) return out;

  const left = POINTER_INSET_X;
  const right = 1 - POINTER_INSET_X;
  const top = bands.top + POINTER_INSET_Y * 0.5;
  const bottom = 1 - POINTER_INSET_Y;

  // In view already? Then the thing itself is the pointer.
  const tw = (m[3] ?? 0) * tx + (m[11] ?? 0) * tz + (m[15] ?? 0);
  if (tw > 1e-6) {
    const sx = (((m[0] ?? 0) * tx + (m[8] ?? 0) * tz + (m[12] ?? 0)) / tw) * 0.5 + 0.5;
    const sy = 0.5 - (((m[1] ?? 0) * tx + (m[9] ?? 0) * tz + (m[13] ?? 0)) / tw) * 0.5;
    const pad = shown ? HYSTERESIS : 0;
    if (sx > pad && sx < 1 - pad && sy > pad && sy < 1 - pad) return out;
  }

  // The way to walk, as it looks on screen: the hero, and a step from the hero toward it.
  const hw = (m[3] ?? 0) * hx + (m[11] ?? 0) * hz + (m[15] ?? 0);
  if (hw <= 1e-6) return out;
  const hsx = (((m[0] ?? 0) * hx + (m[8] ?? 0) * hz + (m[12] ?? 0)) / hw) * 0.5 + 0.5;
  const hsy = 0.5 - (((m[1] ?? 0) * hx + (m[9] ?? 0) * hz + (m[13] ?? 0)) / hw) * 0.5;
  const px = hx + (dx / dist) * 2;
  const pz = hz + (dz / dist) * 2;
  const pw = (m[3] ?? 0) * px + (m[11] ?? 0) * pz + (m[15] ?? 0);
  if (pw <= 1e-6) return out;
  const psx = (((m[0] ?? 0) * px + (m[8] ?? 0) * pz + (m[12] ?? 0)) / pw) * 0.5 + 0.5;
  const psy = 0.5 - (((m[1] ?? 0) * px + (m[9] ?? 0) * pz + (m[13] ?? 0)) / pw) * 0.5;
  const ux = psx - hsx;
  const uy = psy - hsy;
  if (Math.abs(ux) + Math.abs(uy) < 1e-9) return out;
  out.angle = Math.atan2(uy, ux * (aspect > 0 ? aspect : 1));

  // Walk the ray from the hero out to the play area's edge.
  const ox = hsx < left ? left : hsx > right ? right : hsx;
  const oy = hsy < top ? top : hsy > bottom ? bottom : hsy;
  let t = Number.POSITIVE_INFINITY;
  if (ux > 1e-9) t = Math.min(t, (right - ox) / ux);
  else if (ux < -1e-9) t = Math.min(t, (left - ox) / ux);
  if (uy > 1e-9) t = Math.min(t, (bottom - oy) / uy);
  else if (uy < -1e-9) t = Math.min(t, (top - oy) / uy);
  if (!Number.isFinite(t)) return out;
  let x = ox + ux * t;
  let y = oy + uy * t;
  // The bottom band (life, slots) owns the middle of the bottom edge: sit above it.
  const off = x > 0.5 ? x - 0.5 : 0.5 - x;
  const floor = bands.bottom - POINTER_INSET_Y * 0.5;
  if (off < bands.centre + POINTER_INSET_X && y > floor) y = floor;
  // The banner band under the top band is the HUD's own. The small chain name sits in its
  // middle most of a fight: step to the side of it. The one-off line is rare; the stylesheet
  // fades the mark while that is up (`data-zone`).
  out.banner = y < bands.bannerBottom && off < bands.centre + POINTER_INSET_X;
  if (out.banner && off < POINTER_TAG_HALF)
    x = x > 0.5 ? 0.5 + POINTER_TAG_HALF : 0.5 - POINTER_TAG_HALF;
  // The toast band at the right, under the kills.
  if (x > 1 - bands.toastWidth && y < bands.toastBottom + POINTER_INSET_Y * 0.5) {
    y = bands.toastBottom + POINTER_INSET_Y * 0.5;
  }
  if (x < left) x = left;
  if (x > right) x = right;
  out.x01 = x;
  out.y01 = y;
  out.show = true;
  return out;
}

/** Distance as the mark says it: whole metres near, fives far, so it does not flicker. */
export function pointerMetres(dist: number): number {
  return dist < 30 ? Math.round(dist) : Math.round(dist / 5) * 5;
}

export interface Pointer {
  readonly root: HTMLElement;
  /** Call each frame; it does its work a few times a second. */
  update(dt: number, view: PointerView | undefined, m: ArrayLike<number>, bands: HudBands): void;
}

/** Seconds between two placements. The stylesheet eases between them. */
const STEP = 1 / 15;

export function createPointer(doc: Document): Pointer {
  const root = el(doc, 'div', 'gw-pointer');
  root.setAttribute('aria-hidden', 'true');
  const arrow = el(doc, 'i', 'gw-pointer-arrow');
  const text = el(doc, 'span', 'gw-pointer-text');
  const name = el(doc, 'span', 'gw-pointer-name');
  const far = el(doc, 'b', 'gw-pointer-dist');
  text.append(name, far);
  root.append(arrow, text);
  root.hidden = true;

  const win = doc.defaultView;
  const place: PointerPlace = {
    show: false,
    x01: 0,
    y01: 0,
    angle: 0,
    dist: 0,
    banner: false,
  };
  let wait = 0;
  let shown = false;
  let px = -1;
  let py = -1;
  let deg = 1e9;
  let metres = -1;
  let label = '';
  let side = '';
  let zone = false;

  return {
    root,
    update(dt, view, m, bands) {
      wait -= dt;
      if (wait > 0) return;
      wait = STEP;
      const hero = view?.hero;
      const list = view?.objectives ?? view?.shrines;
      const target = hero && list ? nearestObjective(list, hero.x, hero.z) : null;
      if (hero && target) {
        const w = win?.innerWidth ?? 0;
        const h = win?.innerHeight ?? 0;
        placePointer(
          place,
          m,
          h > 0 ? w / h : 16 / 9,
          hero.x,
          hero.z,
          target.x,
          target.z,
          bands,
          shown,
        );
      } else {
        place.show = false;
      }
      if (place.show !== shown) {
        shown = place.show;
        root.hidden = !shown;
      }
      if (!shown || !target) return;
      // Tenths of a percent, whole degrees, whole metres: written only when they change.
      const x = Math.round(place.x01 * 1000);
      const y = Math.round(place.y01 * 1000);
      if (x !== px) {
        px = x;
        root.style.left = `${x / 10}%`;
      }
      if (y !== py) {
        py = y;
        root.style.top = `${y / 10}%`;
      }
      const d = Math.round((place.angle * 180) / Math.PI);
      if (d !== deg) {
        deg = d;
        arrow.style.transform = `rotate(${d}deg)`;
      }
      // The words sit on the inner side of the arrow, so they never run off the frame.
      const s = place.x01 > 0.5 ? 'right' : 'left';
      if (s !== side) {
        side = s;
        root.dataset.side = s;
      }
      if (place.banner !== zone) {
        zone = place.banner;
        if (zone) root.dataset.zone = 'banner';
        else delete root.dataset.zone;
      }
      const l = target.label ?? OBJECTIVE_NAME[target.kind] ?? target.kind;
      if (l !== label) {
        label = l;
        name.textContent = l;
      }
      const mt = pointerMetres(place.dist);
      if (mt !== metres) {
        metres = mt;
        far.textContent = `${mt} m`;
      }
    },
  };
}
