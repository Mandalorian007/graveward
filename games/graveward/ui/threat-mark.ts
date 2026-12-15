/**
 * Where the great ones are. A Grave Knight or the Bell-Eater gets a name over its head while it
 * is on screen, and a mark at the edge of the play area that points at it and says how far when
 * it is not. The banner says "A Grave Knight rose"; this says where.
 *
 * The look is the warnings' own (ash-white on soot with a hot rim, as `warn-arrow.ts`), a step
 * quieter: no beat, smaller. Never a state hue, never gold, never the bone of the quiet pointer
 * to places (`pointer.ts`), so "this hunts you" and "walk here" never look alike.
 *
 * No mark sits over the hero or his pocket (`keepout.ts`), and no two marks, nor a mark and the
 * pointer to places, overlap: a name goes under the great one's feet when the hero is above it
 * on screen (its run at you would come up through the name), and steps aside from another name;
 * an edge mark steps along the edge (critic w13).
 *
 * `placeOver` and `pickThreats` are pure and allocate nothing; `createThreatMarks` owns the DOM
 * and writes it only when something changed.
 */
import { K_BELL_EATER, K_KNIGHT, PHASE_DYING } from '../rules/enemies';
import type { EnemyView } from '../rules/types';
import type { HudBands } from './bands';
import { el } from './dom';
import { type FrameRect, frameRect, heroKeep, meetsRect } from './keepout';
import { placeWarn, type WarnPlace } from './warn-arrow';

/** The most marks at once: the Bell-Eater and the nearest Grave Knights. */
export const THREAT_MARKS = 3;
/**
 * Metres over its feet the name sits: over the head, with a little air (the art's `KIND_HEIGHT`
 * for the Grave Knight and the Bell-Eater, 3.1 and 5.4, plus a little).
 */
const OVER_Y: Readonly<Record<number, number>> = { [K_KNIGHT]: 3.7, [K_BELL_EATER]: 6.0 };
/** Plain names, as the banners say them. */
export const THREAT_NAME: Readonly<Record<number, string>> = {
  [K_KNIGHT]: 'Grave Knight',
  [K_BELL_EATER]: 'Bell-Eater',
};

/** Fills `out` with the indices of the great ones to mark: the Bell-Eater first, then the nearest. */
export function pickThreats(
  e: EnemyView,
  hx: number,
  hz: number,
  out: Int32Array,
  dist: Float32Array,
): number {
  let n = 0;
  for (let i = 0; i < e.count; i++) {
    const k = e.kind[i]!;
    if ((k !== K_KNIGHT && k !== K_BELL_EATER) || e.phase[i] === PHASE_DYING) continue;
    // The Bell-Eater sorts first whatever its distance.
    const d = Math.hypot(e.x[i]! - hx, e.z[i]! - hz) - (k === K_BELL_EATER ? 1e6 : 0);
    // Insertion into a short sorted list.
    let at = n < out.length ? n : out.length - 1;
    if (n >= out.length && d >= dist[at]!) continue;
    while (at > 0 && dist[at - 1]! > d) {
      out[at] = out[at - 1]!;
      dist[at] = dist[at - 1]!;
      at--;
    }
    out[at] = i;
    dist[at] = d;
    if (n < out.length) n++;
  }
  return n;
}

export interface OverPlace {
  show: boolean;
  x01: number;
  y01: number;
}

/**
 * Where the name over a great one at (x, y, z) goes on screen, through the view-projection `m`.
 * Hidden when the point is off the play area; kept under the top band (the boss plate is there).
 */
export function placeOver(
  out: OverPlace,
  m: ArrayLike<number>,
  x: number,
  y: number,
  z: number,
  bands: HudBands,
): OverPlace {
  out.show = false;
  const w = (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[11] ?? 0) * z + (m[15] ?? 0);
  if (w <= 1e-6) return out;
  const sx = (((m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0)) / w) * 0.5 + 0.5;
  const sy = 0.5 - (((m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0)) / w) * 0.5;
  if (sx < 0.03 || sx > 0.97 || sy > 0.98 || sy < -0.2) return out;
  out.x01 = sx;
  out.y01 = Math.max(bands.top + 0.035, sy);
  out.show = true;
  return out;
}

export interface ThreatMarks {
  readonly root: HTMLElement;
  /**
   * Call each frame. `quietBoss`: the Bell-Eater's own warning arrow is up (its attack is louder
   * than where it stands), so its edge mark gives way. `avoid`: the pointer to places, as last
   * placed (`Pointer.box`), which the marks keep off.
   */
  update(
    e: EnemyView,
    hx: number,
    hz: number,
    m: ArrayLike<number>,
    bands: HudBands,
    quietBoss: boolean,
    avoid?: AvoidBox,
  ): void;
}

/** A box the marks keep off, fractions of the frame (the pointer's `PointerBox` fits). */
export interface AvoidBox {
  readonly shown: boolean;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Mark {
  readonly root: HTMLElement;
  readonly arrow: HTMLElement;
  readonly text: HTMLElement;
  readonly name: HTMLElement;
  readonly far: HTMLElement;
  /** '' hidden, 'over' over its head, 'under' under its feet, 'edge' at the edge. */
  at: string;
  px: number;
  py: number;
  deg: number;
  metres: number;
  label: string;
  side: string;
  edgeShown: boolean;
  /** Moved off its own place to clear another label: the tail no longer points at it. */
  moved: boolean;
  /** The words' size in px, read once after they change (no per-frame layout reads). */
  w: number;
  h: number;
  measure: boolean;
}

/** Metres under its feet the name hangs when it goes under: just below the ground ring. */
const UNDER_Y = -0.4;
/** Px between two labels, and the px the tail adds to a name over or under. */
const GAP_PX = 6;
const TAIL_PX = 9;
/** Sizes used until the words have been measured (and in a test DOM, which has no layout). */
const NAME_W_PX = 120;
const NAME_H_PX = 22;
const EDGE_W_PX = 120;
const EDGE_H_PX = 40;
const ARROW_HALF_PX = 18;
/** A name over or under a great one keeps this far (px) in from the side of the frame. */
const SIDE_PX = 8;

export function createThreatMarks(doc: Document): ThreatMarks {
  const root = el(doc, 'div', 'gw-threats');
  root.setAttribute('aria-hidden', 'true');
  const marks: Mark[] = [];
  for (let k = 0; k < THREAT_MARKS; k++) {
    const r = el(doc, 'div', 'gw-threat');
    const arrow = el(doc, 'i', 'gw-threat-arrow');
    const text = el(doc, 'span', 'gw-threat-text');
    const name = el(doc, 'span', 'gw-threat-name');
    const far = el(doc, 'b', 'gw-threat-dist');
    text.append(name, far);
    r.append(arrow, text);
    r.hidden = true;
    root.append(r);
    marks.push({
      root: r,
      arrow,
      text,
      name,
      far,
      at: '',
      px: -1,
      py: -1,
      deg: 1e9,
      metres: -1,
      label: '',
      side: '',
      edgeShown: false,
      moved: false,
      w: 0,
      h: 0,
      measure: true,
    });
  }
  const win = doc.defaultView;
  const picked = new Int32Array(THREAT_MARKS);
  const dist = new Float32Array(THREAT_MARKS);
  const edge: WarnPlace = { show: false, x01: 0, y01: 0, angle: 0 };
  const over: OverPlace = { show: false, x01: 0, y01: 0 };
  const under: OverPlace = { show: false, x01: 0, y01: 0 };
  const keep: FrameRect = frameRect();
  /** The boxes placed so far this frame (l, t, r, b), so no two labels overlap. */
  const placed = new Float32Array(THREAT_MARKS * 4 + 4);
  let placedN = 0;
  const box = new Float32Array(4);

  const hide = (mk: Mark) => {
    if (mk.at === '') return;
    mk.at = '';
    mk.root.hidden = true;
    mk.edgeShown = false;
  };
  const move = (mk: Mark, x01: number, y01: number) => {
    const x = Math.round(x01 * 1000);
    const y = Math.round(y01 * 1000);
    if (x === mk.px && y === mk.py) return;
    mk.px = x;
    mk.py = y;
    // A composited move in the HUD's size-container units: no layout (style.ts `.gw-hud`).
    mk.root.style.transform = `translate(${x / 10}cqw, ${y / 10}cqh)`;
  };
  /** True when `box` meets a label already placed this frame, the pointer, or (`hero`) the hero. */
  const clash = (hero: boolean, avoid: AvoidBox | undefined): boolean => {
    const l = box[0]!;
    const t = box[1]!;
    const r = box[2]!;
    const b = box[3]!;
    if (hero && meetsRect(keep, l, t, r, b)) return true;
    if (avoid?.shown && l < avoid.right && r > avoid.left && t < avoid.bottom && b > avoid.top)
      return true;
    for (let j = 0; j < placedN; j++) {
      const o = j * 4;
      if (l < placed[o + 2]! && r > placed[o]! && t < placed[o + 3]! && b > placed[o + 1]!)
        return true;
    }
    return false;
  };
  const keepBox = () => {
    const o = placedN * 4;
    for (let j = 0; j < 4; j++) placed[o + j] = box[j]!;
    placedN++;
  };
  /**
   * The box of a name and its tail over (`dir` -1: the words above the point) or under (+1) a
   * point at (x, y): the tail is drawn too, so it counts.
   */
  const nameBox = (x: number, y: number, dir: number, hw: number, hh: number) => {
    box[0] = x - hw;
    box[2] = x + hw;
    box[1] = dir < 0 ? y - hh : y;
    box[3] = dir < 0 ? y : y + hh;
  };

  return {
    root,
    update(e, hx, hz, m, bands, quietBoss, avoid) {
      const n = pickThreats(e, hx, hz, picked, dist);
      const w = win?.innerWidth ?? 0;
      const h = win?.innerHeight ?? 0;
      const aspect = h > 0 ? w / h : 16 / 9;
      const vw = w > 0 ? w : 1600;
      const vh = h > 0 ? h : 900;
      heroKeep(keep, m, hx, hz);
      const heroY = keep.on ? (keep.t + keep.b) * 0.5 : 0.5;
      placedN = 0;
      for (let k = 0; k < THREAT_MARKS; k++) {
        const mk = marks[k]!;
        if (k >= n) {
          hide(mk);
          continue;
        }
        const i = picked[k]!;
        const kind = e.kind[i]!;
        const x = e.x[i]!;
        const z = e.z[i]!;
        // Rising, it is still coming out of the ground: the name sits where its head will be.
        placeOver(over, m, x, OVER_Y[kind] ?? 3.5, z, bands);
        placeOver(under, m, x, UNDER_Y, z, bands);
        placeWarn(edge, m, aspect, hx, hz, x, z, bands, mk.edgeShown);
        const label = THREAT_NAME[kind] ?? '';
        if (label !== mk.label) {
          mk.label = label;
          mk.name.textContent = label;
          mk.root.dataset.kind = kind === K_BELL_EATER ? 'boss' : 'elite';
          mk.measure = true;
        }
        let at = '';
        let ax = 0;
        let ay = 0;
        let moved = false;
        if (edge.show) {
          if (!(kind === K_BELL_EATER && quietBoss)) {
            at = 'edge';
            ax = edge.x01;
            ay = edge.y01;
            // The arrow and the words on its inner side; stepped along the edge off any label.
            const left = edge.x01 <= 0.5;
            const tw = ((mk.w > 0 ? mk.w : EDGE_W_PX) + ARROW_HALF_PX + GAP_PX) / vw;
            const hh = ((mk.h > 0 ? mk.h : EDGE_H_PX) * 0.5 + GAP_PX * 0.5) / vh;
            const aw = ARROW_HALF_PX / vw;
            const lo = bands.top + hh;
            const hi = bands.bottom - hh;
            let found = false;
            for (let step = 0; step < 7 && !found; step++) {
              // 0, +1, -1, +2, -2, ...: the nearest free place along the edge.
              const s = step === 0 ? 0 : step & 1 ? (step + 1) >> 1 : -(step >> 1);
              const y = edge.y01 + s * hh * 2;
              if (y < lo || y > hi) continue;
              box[0] = left ? edge.x01 - aw : edge.x01 - tw;
              box[2] = left ? edge.x01 + tw : edge.x01 + aw;
              box[1] = y - hh;
              box[3] = y + hh;
              if (!clash(true, avoid)) {
                found = true;
                ay = y;
              }
            }
            if (!found) at = '';
          }
        } else if (over.show || under.show) {
          // Over its head, unless the hero is above it on screen: then its run at you would
          // come up through the name, so the name hangs under its feet. Never over the hero.
          const hw = ((mk.w > 0 ? mk.w : NAME_W_PX) * 0.5 + GAP_PX * 0.5) / vw;
          const hh = ((mk.h > 0 ? mk.h : NAME_H_PX) + GAP_PX + TAIL_PX) / vh;
          const feetY = under.y01;
          const first = heroY < feetY - 0.01 ? 1 : -1;
          for (let tries = 0; tries < 2 && at === ''; tries++) {
            const dir = tries === 0 ? first : -first;
            const p = dir < 0 ? over : under;
            if (!p.show) continue;
            nameBox(p.x01, p.y01, dir, hw, hh);
            // In from the sides: a great one at the edge of the frame keeps its whole name.
            const side = SIDE_PX / vw;
            let dx = 0;
            if (box[0]! < side) dx = side - box[0]!;
            else if (box[2]! > 1 - side) dx = 1 - side - box[2]!;
            box[0] = box[0]! + dx;
            box[2] = box[2]! + dx;
            // Out of the top band (the elite and boss plates are there) and the bottom one.
            let base = 0;
            if (box[1]! < bands.top) base = bands.top - box[1]!;
            else if (box[3]! > bands.bottom) base = bands.bottom - box[3]!;
            const t0 = box[1]! + base;
            // Another name or the pointer already there: the nearest free place up or down.
            for (let step = 0; step < 5 && at === ''; step++) {
              const sh = step === 0 ? 0 : step & 1 ? (step + 1) >> 1 : -(step >> 1);
              box[1] = t0 + sh * hh;
              box[3] = box[1] + hh;
              if (box[1] < bands.top || box[3] > bands.bottom) continue;
              if (clash(true, avoid)) continue;
              at = dir < 0 ? 'over' : 'under';
              ax = p.x01 + dx;
              // The anchor the words and tail hang from: the box's foot over it, its head under.
              ay = dir < 0 ? box[3] : box[1];
              moved = base !== 0 || sh !== 0 || dx !== 0;
            }
          }
        }
        if (at === '') {
          hide(mk);
          continue;
        }
        keepBox();
        if (at !== mk.at) {
          mk.at = at;
          mk.root.dataset.at = at;
          mk.root.hidden = false;
          mk.measure = true;
        }
        if (moved !== mk.moved) {
          mk.moved = moved;
          if (moved) mk.root.dataset.moved = '';
          else delete mk.root.dataset.moved;
        }
        mk.edgeShown = at === 'edge';
        move(mk, ax, ay);
        if (at === 'edge') {
          const d = Math.round((edge.angle * 180) / Math.PI);
          if (d !== mk.deg) {
            mk.deg = d;
            mk.arrow.style.transform = `rotate(${d}deg)`;
          }
          const s = edge.x01 > 0.5 ? 'right' : 'left';
          if (s !== mk.side) {
            mk.side = s;
            mk.root.dataset.side = s;
          }
          const d2 = Math.hypot(x - hx, z - hz);
          const metres = d2 < 30 ? Math.round(d2) : Math.round(d2 / 5) * 5;
          if (metres !== mk.metres) {
            if (metres >= 10 !== mk.metres >= 10) mk.measure = true;
            mk.metres = metres;
            mk.far.textContent = `${metres} m`;
          }
        }
        if (mk.measure) {
          mk.measure = false;
          mk.w = mk.text.offsetWidth;
          mk.h = mk.text.offsetHeight;
        }
      }
    },
  };
}
