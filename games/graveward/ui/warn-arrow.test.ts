// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { HUD_BANDS } from './bands';
import { createWarnArrow, placeWarn, WARN_INSET_X, type WarnPlace } from './warn-arrow';

/** A flat camera on an upright phone: 20 m across and 43 m down the frame, +z down the screen. */
const M = new Float32Array(16);
M[0] = 1 / 10;
M[9] = -1 / 21.6;
M[15] = 1;
const ASPECT = 390 / 844;

function place(tx: number, tz: number, shown = false): WarnPlace {
  const out: WarnPlace = { show: false, x01: 0, y01: 0, angle: 0 };
  return placeWarn(out, M, ASPECT, 0, 0, tx, tz, HUD_BANDS, shown);
}

describe('the boss warning arrow', () => {
  it('stays hidden while the Bell-Eater is in view', () => {
    expect(place(6, 0).show).toBe(false);
    expect(place(-6, 5).show).toBe(false);
  });

  it('points at a Bell-Eater past the side edge, from that side', () => {
    const east = place(14, 0);
    expect(east.show).toBe(true);
    expect(east.x01).toBeCloseTo(1 - WARN_INSET_X, 5);
    expect(Math.abs(east.angle)).toBeLessThan(0.01);
    const west = place(-14, 2);
    expect(west.show).toBe(true);
    expect(west.x01).toBeCloseTo(WARN_INSET_X, 5);
  });

  it('counts a Bell-Eater under the boss plate as unseen, and stays out of the HUD bands', () => {
    // 14 m up the screen: its feet are in the top band.
    const up = place(0, -14);
    expect(up.show).toBe(true);
    expect(up.y01).toBeGreaterThan(HUD_BANDS.top);
    const down = place(0, 40);
    expect(down.show).toBe(true);
    expect(down.y01).toBeLessThan(HUD_BANDS.bottom);
  });

  it('does not flicker at the edge', () => {
    // Just inside the seen edge: hidden if it was hidden, still up if it was up.
    const x = 0.5 - 0.05 - 0.01;
    expect(place(x * 20, 0).show).toBe(false);
    expect(place(x * 20, 0, true).show).toBe(true);
  });

  it('names the attack and hides when the windup is not one it points at', () => {
    const a = createWarnArrow(document);
    a.update('charge', M, 0, 0, 14, 0, HUD_BANDS);
    // happy-dom has a window size; the mark is up and names the charge.
    expect(a.root.hidden).toBe(false);
    expect(a.root.textContent).toBe('Charge');
    a.update('toll', M, 0, 0, -14, 0, HUD_BANDS);
    expect(a.root.textContent).toBe('Toll');
    expect(a.root.dataset.side).toBe('left');
    a.update('slam', M, 0, 0, -14, 0, HUD_BANDS);
    expect(a.root.hidden).toBe(true);
    a.update('', M, 0, 0, -14, 0, HUD_BANDS);
    expect(a.root.hidden).toBe(true);
  });
});
