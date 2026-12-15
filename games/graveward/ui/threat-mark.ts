/**
 * Where the great ones are. A Grave Knight or the Bell-Eater gets a name over its head while it
 * is on screen, and a mark at the edge of the play area that points at it and says how far when
 * it is not. The banner says "A Grave Knight rose"; this says where.
 *
 * The look is the warnings' own (ash-white on soot with a hot rim, as `warn-arrow.ts`), a step
 * quieter: no beat, smaller. Never a state hue, never gold, never the bone of the quiet pointer
 * to places (`pointer.ts`), so "this hunts you" and "walk here" never look alike.
 *
 * `placeOver` and `pickThreats` are pure and allocate nothing; `createThreatMarks` owns the DOM
 * and writes it only when something changed.
 */
import { K_BELL_EATER, K_KNIGHT, PHASE_DYING } from '../rules/enemies';
import type { EnemyView } from '../rules/types';
import type { HudBands } from './bands';
import { el } from './dom';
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
   * than where it stands), so its edge mark gives way.
   */
  update(
    e: EnemyView,
    hx: number,
    hz: number,
    m: ArrayLike<number>,
    bands: HudBands,
    quietBoss: boolean,
  ): void;
}

interface Mark {
  readonly root: HTMLElement;
  readonly arrow: HTMLElement;
  readonly name: HTMLElement;
  readonly far: HTMLElement;
  /** '' hidden, 'over' over its head, 'edge' at the edge. */
  at: string;
  px: number;
  py: number;
  deg: number;
  metres: number;
  label: string;
  side: string;
  edgeShown: boolean;
}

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
    });
  }
  const win = doc.defaultView;
  const picked = new Int32Array(THREAT_MARKS);
  const dist = new Float32Array(THREAT_MARKS);
  const edge: WarnPlace = { show: false, x01: 0, y01: 0, angle: 0 };
  const over: OverPlace = { show: false, x01: 0, y01: 0 };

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

  return {
    root,
    update(e, hx, hz, m, bands, quietBoss) {
      const n = pickThreats(e, hx, hz, picked, dist);
      const w = win?.innerWidth ?? 0;
      const h = win?.innerHeight ?? 0;
      const aspect = h > 0 ? w / h : 16 / 9;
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
        placeWarn(edge, m, aspect, hx, hz, x, z, bands, mk.edgeShown);
        let at = '';
        if (edge.show) at = kind === K_BELL_EATER && quietBoss ? '' : 'edge';
        else if (over.show) at = 'over';
        if (at === '') {
          hide(mk);
          continue;
        }
        if (at !== mk.at) {
          mk.at = at;
          mk.root.dataset.at = at;
          mk.root.hidden = false;
        }
        mk.edgeShown = at === 'edge';
        const label = THREAT_NAME[kind] ?? '';
        if (label !== mk.label) {
          mk.label = label;
          mk.name.textContent = label;
          mk.root.dataset.kind = kind === K_BELL_EATER ? 'boss' : 'elite';
        }
        if (at === 'over') {
          move(mk, over.x01, over.y01);
          continue;
        }
        move(mk, edge.x01, edge.y01);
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
          mk.metres = metres;
          mk.far.textContent = `${metres} m`;
        }
      }
    },
  };
}
