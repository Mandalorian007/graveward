// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  Enemies,
  K_BELL_EATER,
  K_KNIGHT,
  K_SHAMBLER,
  PHASE_ACTIVE,
  PHASE_DYING,
} from '../rules/enemies';
import { HUD_BANDS } from './bands';
import { frameRect, heroKeep, meetsRect } from './keepout';
import { createThreatMarks, pickThreats, placeOver, THREAT_MARKS } from './threat-mark';

/** A flat camera on a wide screen: 32 m across and 18 m down the frame, +z down the screen. */
const M = new Float32Array(16);
M[0] = 1 / 16;
M[9] = -1 / 9;
M[15] = 1;

function crowd(...at: [kind: number, x: number, z: number, dying?: boolean][]) {
  const en = new Enemies();
  for (const [k, x, z, dying] of at) {
    const i = en.spawn(k, x, z, 1, 1);
    en.view.phase[i] = dying ? PHASE_DYING : PHASE_ACTIVE;
  }
  return en.view;
}

describe('which great ones get a mark', () => {
  it('marks the Bell-Eater first, then the nearest Grave Knights, and never the rest', () => {
    const e = crowd(
      [K_SHAMBLER, 1, 0],
      [K_KNIGHT, 9, 0],
      [K_KNIGHT, 3, 0],
      [K_BELL_EATER, 40, 0],
      [K_KNIGHT, 20, 0],
      [K_KNIGHT, 5, 0, true],
    );
    const out = new Int32Array(THREAT_MARKS);
    const d = new Float32Array(THREAT_MARKS);
    const n = pickThreats(e, 0, 0, out, d);
    expect(n).toBe(3);
    expect(Array.from(out).map((i) => [e.kind[i], e.x[i]])).toEqual([
      [K_BELL_EATER, 40],
      [K_KNIGHT, 3],
      [K_KNIGHT, 9],
    ]);
  });
});

describe('the name over its head', () => {
  it('sits over a great one in view, and is not shown off the play area', () => {
    const out = { show: false, x01: 0, y01: 0 };
    expect(placeOver(out, M, 4, 3.7, 0, HUD_BANDS).show).toBe(true);
    expect(out.x01).toBeCloseTo(0.5 + 4 / 32, 5);
    expect(placeOver(out, M, 30, 3.7, 0, HUD_BANDS).show).toBe(false);
  });
});

describe('the marks', () => {
  it('say "Grave Knight" over one in view, and point at one off screen with how far', () => {
    Object.assign(window, { innerWidth: 1600, innerHeight: 900 });
    const tm = createThreatMarks(document);
    document.body.append(tm.root);
    tm.update(crowd([K_KNIGHT, 6, 0]), 0, 0, M, HUD_BANDS, false);
    const first = tm.root.querySelector<HTMLElement>('.gw-threat')!;
    expect(first.hidden).toBe(false);
    expect(first.dataset.at).toBe('over');
    expect(first.textContent).toContain('Grave Knight');
    tm.update(crowd([K_KNIGHT, 40, 0]), 0, 0, M, HUD_BANDS, false);
    expect(first.dataset.at).toBe('edge');
    expect(first.dataset.side).toBe('right');
    expect(first.textContent).toContain('40 m');
    tm.update(crowd([K_SHAMBLER, 4, 0]), 0, 0, M, HUD_BANDS, false);
    expect(first.hidden).toBe(true);
  });

  it("gives way to the Bell-Eater's own warning arrow at the edge", () => {
    Object.assign(window, { innerWidth: 1600, innerHeight: 900 });
    const tm = createThreatMarks(document);
    tm.update(crowd([K_BELL_EATER, -40, 0]), 0, 0, M, HUD_BANDS, true);
    expect(tm.root.querySelector<HTMLElement>('.gw-threat')!.hidden).toBe(true);
    tm.update(crowd([K_BELL_EATER, -40, 0]), 0, 0, M, HUD_BANDS, false);
    const m = tm.root.querySelector<HTMLElement>('.gw-threat')!;
    expect(m.hidden).toBe(false);
    expect(m.dataset.kind).toBe('boss');
    expect(m.textContent).toContain('Bell-Eater');
  });

  /** A camera that shows height: up the world is up the frame. */
  const TILT = new Float32Array(M);
  TILT[5] = 1 / 12;
  /** Where a mark sits, 0..1: marks move by `translate(Xcqw, Ycqh)` (no layout). */
  const at = (el: HTMLElement, axis: 0 | 1): number => {
    const m = /translate\(([-\d.]+)cqw, ([-\d.]+)cqh\)/.exec(el.style.transform);
    if (!m) throw new Error(`no translate on the mark: '${el.style.transform}'`);
    return Number.parseFloat(m[axis + 1]!) / 100;
  };

  it('never names a great one over the hero, and hangs the name under it when the hero is above', () => {
    Object.assign(window, { innerWidth: 1600, innerHeight: 900 });
    const tm = createThreatMarks(document);
    const keep = heroKeep(frameRect(), TILT, 0, 0);
    const mk = tm.root.querySelector<HTMLElement>('.gw-threat')!;
    // South of the hero (down the frame): its run at him comes up the frame, so not over its head.
    tm.update(crowd([K_KNIGHT, 0.5, 4]), 0, 0, TILT, HUD_BANDS, false);
    expect(mk.dataset.at).toBe('under');
    // North of him: over its head as before.
    tm.update(crowd([K_KNIGHT, 0.5, -5]), 0, 0, TILT, HUD_BANDS, false);
    expect(mk.dataset.at).toBe('over');
    // Anywhere round him, a shown name's box stays off him.
    for (let a = 0; a < 360; a += 10) {
      const r = (a * Math.PI) / 180;
      for (const d of [2.5, 4, 6]) {
        tm.update(
          crowd([K_KNIGHT, Math.sin(r) * d, Math.cos(r) * d]),
          0,
          0,
          TILT,
          HUD_BANDS,
          false,
        );
        if (mk.hidden || mk.dataset.at === 'edge') continue;
        const x = at(mk, 0);
        const y = at(mk, 1);
        const hw = 63 / 1600;
        const h = 37 / 900;
        const t = mk.dataset.at === 'over' ? y - h : y;
        expect(meetsRect(keep, x - hw, t, x + hw, t + h), `${a} ${d}`).toBe(false);
      }
    }
  });

  it('keeps the Bell-Eater and a Grave Knight from sharing one place', () => {
    Object.assign(window, { innerWidth: 1600, innerHeight: 900 });
    const tm = createThreatMarks(document);
    tm.update(crowd([K_BELL_EATER, 6, -4], [K_KNIGHT, 6.5, -4]), 0, 0, TILT, HUD_BANDS, false);
    const [boss, knight] = [...tm.root.querySelectorAll<HTMLElement>('.gw-threat')];
    expect(boss!.hidden).toBe(false);
    expect(knight!.hidden).toBe(false);
    expect(boss!.dataset.kind).toBe('boss');
    const apart = Math.abs(at(boss!, 1) - at(knight!, 1));
    expect(apart).toBeGreaterThanOrEqual((22 + 6) / 900 - 1e-3);
    // Both under the top band, where the boss plate is.
    for (const m of [boss!, knight!]) expect(at(m, 1)).toBeGreaterThan(HUD_BANDS.top);
  });

  it('keeps the whole name in the frame when a great one stands at its side', () => {
    // A phone held upright: half a name is a sixth of the frame.
    Object.assign(window, { innerWidth: 400, innerHeight: 900 });
    const tm = createThreatMarks(document);
    const mk = tm.root.querySelector<HTMLElement>('.gw-threat')!;
    tm.update(crowd([K_KNIGHT, -13, 0]), 0, 0, M, HUD_BANDS, false);
    expect(mk.dataset.at).toBe('over');
    // Its own x is 9% in, less than half a name: the name slides in and drops its tail.
    expect(at(mk, 0)).toBeGreaterThanOrEqual((8 + 60) / 400 - 1e-3);
    expect(mk.dataset.moved).toBe('');
  });

  it('steps an edge mark off the pointer to places', () => {
    Object.assign(window, { innerWidth: 1600, innerHeight: 900 });
    const tm = createThreatMarks(document);
    const mk = tm.root.querySelector<HTMLElement>('.gw-threat')!;
    tm.update(crowd([K_KNIGHT, 40, 0]), 0, 0, M, HUD_BANDS, false);
    const y0 = at(mk, 1);
    const avoid = { shown: true, left: 0.8, right: 0.95, top: y0 - 0.03, bottom: y0 + 0.03 };
    tm.update(crowd([K_KNIGHT, 40, 0]), 0, 0, M, HUD_BANDS, false, avoid);
    const y1 = at(mk, 1);
    expect(Math.abs(y1 - y0)).toBeGreaterThan(0.05);
  });
});
