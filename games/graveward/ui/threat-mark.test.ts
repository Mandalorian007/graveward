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
    tm.update(crowd([K_KNIGHT, 3, 0]), 0, 0, M, HUD_BANDS, false);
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
});
