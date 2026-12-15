// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { HUD_BANDS, HUD_BANDS_COMPACT, inBands } from './bands';
import { frameRect, heroKeep, meetsRect } from './keepout';
import {
  createPointer,
  nearestObjective,
  OBJECTIVE_WHY,
  type PointerPlace,
  placePointer,
  pointerMetres,
  WHY_SECONDS,
} from './pointer';

/** A flat camera: 80 m across and 45 m down the frame, +x right, +z down the screen. */
const M = new Float32Array(16);
M[0] = 1 / 40;
M[9] = -1 / 22.5;
M[15] = 1;
const ASPECT = 16 / 9;

function place(tx: number, tz: number, shown = false, bands = HUD_BANDS): PointerPlace {
  const out: PointerPlace = {
    show: false,
    x01: 0,
    y01: 0,
    angle: 0,
    dist: 0,
    banner: false,
  };
  return placePointer(out, M, ASPECT, 0, 0, tx, tz, bands, shown);
}

describe('the off-screen pointer', () => {
  it('stays hidden while the thing is in view, or under your feet', () => {
    expect(place(20, 10).show).toBe(false);
    expect(place(3, 0).show).toBe(false);
  });

  it('sits at the edge on the side to walk to, with the distance', () => {
    const east = place(100, 0);
    expect(east.show).toBe(true);
    expect(east.x01).toBeCloseTo(0.94, 2);
    expect(east.y01).toBeCloseTo(0.5, 2);
    expect(east.angle).toBeCloseTo(0, 3);
    expect(east.dist).toBe(100);
    const west = place(-100, 0);
    expect(west.x01).toBeCloseTo(0.06, 2);
    expect(Math.abs(west.angle)).toBeCloseTo(Math.PI, 3);
    // Up the screen: under the top band, never in it.
    const north = place(0, -100);
    expect(north.y01).toBeGreaterThan(HUD_BANDS.top);
    expect(north.angle).toBeCloseTo(-Math.PI / 2, 3);
  });

  it('keeps out of the top, bottom and toast bands and off the chain name, at any bearing, on either frame', () => {
    for (const bands of [HUD_BANDS, HUD_BANDS_COMPACT]) {
      for (let a = 0; a < 360; a += 3) {
        const r = (a * Math.PI) / 180;
        const p = place(Math.sin(r) * 150, -Math.cos(r) * 150, false, bands);
        expect(p.show).toBe(true);
        // The banner band (the chain name) is the HUD's own too: the mark steps under it.
        expect(inBands(p.x01, p.y01, bands), `bearing ${a}`).toBe(false);
        expect(p.y01, `bearing ${a}`).toBeGreaterThan(bands.top);
        expect(p.x01).toBeGreaterThanOrEqual(0.06 - 1e-9);
        expect(p.x01).toBeLessThanOrEqual(0.94 + 1e-9);
      }
    }
  });

  it('never stands over the hero or in the column over and under him, at any bearing', () => {
    // A tilted camera, so the hero's height shows: the hero is at the middle of the frame.
    const tilt = new Float32Array(M);
    tilt[5] = 1 / 30;
    const keep = heroKeep(frameRect(), tilt, 0, 0);
    expect(keep.on).toBe(true);
    for (const bands of [HUD_BANDS, HUD_BANDS_COMPACT]) {
      for (let a = 0; a < 360; a += 3) {
        const r = (a * Math.PI) / 180;
        const out: PointerPlace = { show: false, x01: 0, y01: 0, angle: 0, dist: 0, banner: false };
        const p = placePointer(
          out,
          tilt,
          ASPECT,
          0,
          0,
          Math.sin(r) * 150,
          -Math.cos(r) * 150,
          bands,
          false,
        );
        expect(p.show).toBe(true);
        // The mark and words about a sixth of the frame wide, either side: clear of the hero.
        expect(
          meetsRect(keep, p.x01 - 0.16, p.y01 - 0.04, p.x01 + 0.16, p.y01 + 0.04),
          `${a}`,
        ).toBe(false);
        // Not in the middle column above the banner band's foot or under the bottom band's top.
        const off = Math.abs(p.x01 - 0.5);
        if (off < bands.centre + 0.06 - 1e-9) {
          expect(p.y01, `bearing ${a}`).toBeGreaterThan(bands.bannerBottom);
          expect(p.y01, `bearing ${a}`).toBeLessThan(bands.bottom - 0.035 + 1e-9);
        }
        // Due north it leans to the side the way leans, and still points up.
        if (a === 0) expect(Math.abs(p.angle + Math.PI / 2)).toBeLessThan(1e-3);
      }
    }
  });

  it('does not flicker at the edge of the view', () => {
    // Just outside the frame: shown. Once shown, it stays until the thing is well inside.
    expect(place(41, 0).show).toBe(true);
    expect(place(39.5, 0, false).show).toBe(false);
    expect(place(39.5, 0, true).show).toBe(true);
    expect(place(30, 0, true).show).toBe(false);
  });

  it('points at the nearest thing that is ready', () => {
    const list = [
      { kind: 'pyre', x: 10, z: 0, ready01: 0.3 },
      { kind: 'font', x: 50, z: 0, ready01: 1 },
      { kind: 'storm', x: -30, z: 0 },
    ];
    expect(nearestObjective(list, 0, 0)?.kind).toBe('storm');
    expect(nearestObjective(list, 40, 0)?.kind).toBe('font');
    expect(nearestObjective([list[0]!], 0, 0)).toBeNull();
    expect(pointerMetres(17.4)).toBe(17);
    expect(pointerMetres(62)).toBe(60);
  });

  it('writes the mark: a name, metres, a side, and nothing while hidden', () => {
    // Already told what a font is: just its name and how far.
    const p = createPointer(document, new Set(['font']));
    p.update(1, { hero: { x: 0, z: 0 }, shrines: [] }, M, HUD_BANDS);
    expect(p.root.hidden).toBe(true);
    const view = { hero: { x: 0, z: 0 }, objectives: [{ kind: 'font', x: 100, z: 0 }] };
    p.update(1, view, M, HUD_BANDS);
    expect(p.root.hidden).toBe(false);
    expect(p.root.textContent).toBe('Font100 m');
    expect(p.root.dataset.side).toBe('right');
    expect(p.root.style.left).toBe('94%');
    // Too soon to place again: nothing is read or written.
    view.objectives[0]!.x = -100;
    p.update(0.01, view, M, HUD_BANDS);
    expect(p.root.dataset.side).toBe('right');
    p.update(1, view, M, HUD_BANDS);
    expect(p.root.dataset.side).toBe('left');
    p.update(1, undefined, M, HUD_BANDS);
    expect(p.root.hidden).toBe(true);
  });

  it('says what a place is for the first time it points at one, then only its name', () => {
    const told = new Set<string>();
    const p = createPointer(document, told);
    const view = { hero: { x: 0, z: 0 }, objectives: [{ kind: 'pyre', x: 100, z: 0 }] };
    p.update(1, view, M, HUD_BANDS);
    expect(p.root.textContent).toBe(`Pyre${OBJECTIVE_WHY.pyre}100 m`);
    expect(told.has('pyre')).toBe(true);
    for (let t = 0; t < WHY_SECONDS + 1; t++) p.update(1, view, M, HUD_BANDS);
    expect(p.root.querySelector<HTMLElement>('.gw-pointer-why')!.hidden).toBe(true);
    // A second mark in the same session does not say it again.
    const again = createPointer(document, told);
    again.update(1, view, M, HUD_BANDS);
    expect(again.root.textContent).toBe('Pyre100 m');
    for (const kind of ['font', 'pyre', 'storm']) expect(OBJECTIVE_WHY[kind]).toBeTruthy();
  });
});
