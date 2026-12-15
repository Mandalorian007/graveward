/**
 * The off-screen pointer: one quiet mark at the edge of the play area that says which way the
 * nearest thing worth walking to lies, and how far. The yard is too large to find a shrine by
 * wandering.
 *
 * It reads a list of objectives (see docs/workstreams/ui.md "Proposed field"): today that is
 * `RunView.shrines` that are ready; when the map lane adds `RunView.objectives` it is read in
 * its place. The mark is bone on dark iron: never a state hue, never gold. It keeps out of
 * the top, bottom and toast bands (`bands.ts`), out of the middle column over and under the hero
 * (the chain name, the low prompts), and off the hero's keep-out (`keepout.ts`).
 *
 * `placePointer` is pure and allocates nothing; `createPointer` owns the DOM and writes it only
 * when something changed, a few times a second.
 */
import type { HudBands } from './bands';
import { el } from './dom';
import { type FrameRect, frameRect, heroKeep, meetsRect } from './keepout';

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

/**
 * What each place does for you, in a few plain words. The mark says it under the name the first
 * time it points at that kind of place in a session, and the pause menu says it always.
 */
export const OBJECTIVE_WHY: Readonly<Record<string, string>> = {
  font: 'Walk to it to heal',
  pyre: 'Walk to it to burn an elite',
  storm: 'Walk to it to call lightning',
  reliquary: 'Gear to choose from',
};

/** Seconds the plain words stay under the name the first time a kind is pointed at. */
export const WHY_SECONDS = 9;

/** Inset of the mark from the left, right and bottom edges, as a fraction of the frame. */
export const POINTER_INSET_X = 0.06;
export const POINTER_INSET_Y = 0.07;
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
  /** Always false now: the mark keeps out of the banner band (kept for readers of the shape). */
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
  // The middle column, top and bottom, is the HUD's and the hero's: the chain name and the line
  // over the hero's head, the bottom band and the low prompts under his feet. A mark there sat on
  // the hero (critic w13, "Font 23 m"), so it slides along the edge out of the column, to the
  // side the way leans, and the arrow still points the way.
  const off = x > 0.5 ? x - 0.5 : 0.5 - x;
  const floor = bands.bottom - POINTER_INSET_Y * 0.5;
  const aside = bands.centre + POINTER_INSET_X;
  if (off < aside && (y > floor || y < bands.bannerBottom)) {
    const east = ux > 1e-9 ? true : ux < -1e-9 ? false : x >= 0.5;
    x = east ? 0.5 + aside : 0.5 - aside;
    if (y > floor) y = floor;
  }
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

/** Where the mark stands now, for keeping damage numbers off it (fractions of the frame). */
export interface PointerBox {
  shown: boolean;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Pointer {
  readonly root: HTMLElement;
  /** The mark's box as last placed (read by the damage numbers; written a few times a second). */
  readonly box: PointerBox;
  /** Call each frame; it does its work a few times a second. */
  /**
   * `prompting`: a first-night prompt stands low in the middle, where the mark then gives way;
   * a mark hidden that way does not spend its one explanation.
   */
  update(
    dt: number,
    view: PointerView | undefined,
    m: ArrayLike<number>,
    bands: HudBands,
    prompting?: boolean,
  ): void;
}

/** Half the arrow's size, CSS px, with a little air (the stylesheet draws it up to 30 px wide). */
const POINTER_ARROW_HALF_PX = 26;

/** Seconds between two placements. The stylesheet eases between them. */
const STEP = 1 / 15;

/**
 * `told`: the kinds whose plain words have been said this session (shared across nights, so each
 * is explained once).
 */
export function createPointer(doc: Document, told: Set<string> = new Set()): Pointer {
  const root = el(doc, 'div', 'gw-pointer');
  root.setAttribute('aria-hidden', 'true');
  const arrow = el(doc, 'i', 'gw-pointer-arrow');
  const text = el(doc, 'span', 'gw-pointer-text');
  const name = el(doc, 'span', 'gw-pointer-name');
  const why = el(doc, 'span', 'gw-pointer-why');
  why.hidden = true;
  const far = el(doc, 'b', 'gw-pointer-dist');
  text.append(name, why, far);
  const box: PointerBox = { shown: false, left: 0, right: 0, top: 0, bottom: 0 };
  /** The words' size in px, read once after they change (one layout read, not per frame). */
  let textW = 0;
  let textH = 0;
  let measure = true;
  /** The kind being explained now, and seconds left. */
  let whyKind = '';
  let whyLeft = 0;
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
  /** Held back because it would sit over the hero. */
  let kept = false;
  const keep: FrameRect = frameRect();
  let px = -1;
  let py = -1;
  let deg = 1e9;
  let metres = -1;
  let label = '';
  let side = '';
  let zone = '';

  return {
    root,
    box,
    update(dt, view, m, bands, prompting = false) {
      if (whyLeft > 0 && shown && !(prompting && zone === 'low')) {
        whyLeft -= dt;
        if (whyLeft <= 0) {
          why.hidden = true;
          measure = true;
        }
      }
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
        root.hidden = !shown || kept;
        box.shown = shown && !kept;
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
      // Low in the middle is where the first night's prompts stand: the mark gives way to them.
      const z = place.banner
        ? 'banner'
        : Math.abs(place.x01 - 0.5) < bands.centre && place.y01 > 0.5
          ? 'low'
          : '';
      if (z !== zone) {
        zone = z;
        if (z) root.dataset.zone = z;
        else delete root.dataset.zone;
      }
      const l = target.label ?? OBJECTIVE_NAME[target.kind] ?? target.kind;
      if (l !== label) {
        label = l;
        name.textContent = l;
        measure = true;
      }
      // The first time a kind is pointed at, say what it is for, under its name.
      const w = OBJECTIVE_WHY[target.kind];
      const heard = !(prompting && zone === 'low');
      if (w && heard && !told.has(target.kind)) {
        told.add(target.kind);
        whyKind = target.kind;
        whyLeft = WHY_SECONDS;
        why.textContent = w;
        why.hidden = false;
        measure = true;
      } else if (whyLeft > 0 && whyKind !== target.kind) {
        whyLeft = 0;
        why.hidden = true;
        measure = true;
      }
      const mt = pointerMetres(place.dist);
      if (mt !== metres) {
        metres = mt;
        far.textContent = `${mt} m`;
      }
      if (measure) {
        measure = false;
        textW = text.offsetWidth;
        textH = text.offsetHeight;
      }
      // The box damage numbers keep off: the arrow, and the words on its inner side.
      const vw = win?.innerWidth ?? 0;
      const vh = win?.innerHeight ?? 0;
      if (vw > 0 && vh > 0) {
        const half = POINTER_ARROW_HALF_PX / vw;
        const reach = (POINTER_ARROW_HALF_PX + 7 + textW) / vw;
        const hh = Math.max(POINTER_ARROW_HALF_PX, textH / 2) / vh;
        box.left = s === 'right' ? place.x01 - reach : place.x01 - half;
        box.right = s === 'right' ? place.x01 + half : place.x01 + reach;
        box.top = place.y01 - hh;
        box.bottom = place.y01 + hh;
      }
      // Never over the hero: the mark keeps out of the middle column, so this is a last guard
      // (a narrow frame, long words). A mark that would cover him waits until it would not.
      if (hero) heroKeep(keep, m, hero.x, hero.z);
      else keep.on = false;
      const covers = meetsRect(keep, box.left, box.top, box.right, box.bottom);
      if (covers !== kept) {
        kept = covers;
        root.hidden = kept;
        box.shown = !kept;
      }
    },
  };
}
