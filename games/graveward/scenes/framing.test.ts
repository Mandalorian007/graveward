import { describe, expect, it } from 'vitest';
import { LUNGE } from '../rules/lunge';
import { HUD_BANDS } from '../ui/bands';
import { type BarFrame, clearOfBar, framePull, NIGHT_FOV, SIDE_REACH, sideReach } from './framing';

const BASE = 22;
const PITCH = (52 * Math.PI) / 180;

/** Metres of ground from the focus to the top and bottom edges of the screen. */
function ground(dist: number): { ahead: number; behind: number } {
  const h = dist * Math.sin(PITCH);
  const back = dist * Math.cos(PITCH);
  const half = NIGHT_FOV / 2;
  return {
    ahead: h / Math.tan(PITCH - half) - back,
    behind: back - h / Math.tan(PITCH + half),
  };
}

describe('framePull', () => {
  it('keeps the 16:9 distance on wide and square-ish windows', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1366, 768],
      [844, 390],
      [1024, 768],
      [1100, 1000],
    ] as const) {
      expect(framePull(w / h, BASE), `${w}x${h}`).toBe(1);
    }
    // A square window is just short of the reach: a 6% pull, not a jump.
    expect(framePull(1, BASE)).toBeCloseTo(1.06, 2);
  });

  it('pulls back on an upright phone until the width shows the side reach', () => {
    for (const [w, h] of [
      [390, 844],
      [360, 780],
      [430, 932],
    ] as const) {
      const pull = framePull(w / h, BASE);
      expect(pull, `${w}x${h}`).toBeGreaterThan(2);
      expect(pull).toBeLessThan(2.5);
      expect(sideReach(w / h, BASE * pull)).toBeCloseTo(SIDE_REACH, 6);
    }
  });

  it('shows every wraith lunge start on screen, side to side', () => {
    expect(SIDE_REACH).toBeGreaterThanOrEqual(LUNGE.far + 0.4);
  });

  it('shows more ground up and down an upright phone than a 16:9 screen', () => {
    const wide = ground(BASE);
    const tall = ground(BASE * framePull(390 / 844, BASE));
    expect(wide.ahead).toBeCloseTo(14.2, 0);
    expect(wide.behind).toBeCloseTo(7.9, 0);
    expect(tall.ahead).toBeCloseTo(32.6, 0);
    expect(tall.behind).toBeCloseTo(18.2, 0);
  });

  it('never pulls on a nonsense size', () => {
    expect(framePull(0, BASE)).toBe(1);
    expect(framePull(Number.NaN, BASE)).toBe(1);
  });
});

/** Where a point `u` m up the screen from the focus, `y` m high, lands on screen (0 top, 1 bottom). */
function screenY(u: number, y: number, dist: number): number {
  const h = dist * Math.sin(PITCH) - y;
  const back = dist * Math.cos(PITCH) + u;
  const a = PITCH - Math.atan2(h, back);
  return 0.5 - Math.tan(a) / (2 * Math.tan(NIGHT_FOV / 2));
}

describe('clearOfBar', () => {
  const B = HUD_BANDS;
  const D = 27;
  const out: BarFrame = { up: 0, pull: 1 };
  /** Frame the pair; return where the Bell-Eater's feet and the warden's head and feet land. */
  const frame = (bellUp: number, bellSide = 0, up0 = 0) => {
    clearOfBar(out, up0, bellUp, bellSide, D, PITCH, 16 / 9, B);
    const d = D * out.pull;
    return {
      bellFeet: screenY(bellUp - out.up, 0, d),
      bellBody: screenY(bellUp - out.up, 4, d),
      heroHead: screenY(-out.up, 2.4, d),
      heroFeet: screenY(-out.up, 0, d),
    };
  };

  it('leaves the camera alone when the Bell-Eater is clear of the HUD', () => {
    frame(2);
    expect(out.up).toBe(0);
    expect(out.pull).toBe(1);
    // Off the side of the screen: nothing to frame.
    frame(-9, 40);
    expect(out.up).toBe(0);
  });

  it('lifts a Bell-Eater out from under the skill bar, keeping the warden clear', () => {
    // As the critic saw it: the Bell-Eater 8 m down the screen, under the bar.
    expect(screenY(-8, 0, D)).toBeGreaterThan(B.bottom);
    const s = frame(-8);
    expect(s.bellFeet).toBeLessThan(B.bottom);
    expect(s.heroHead).toBeGreaterThan(B.bannerBottom);
    expect(s.heroFeet).toBeLessThan(B.bottom);
    expect(out.pull).toBeLessThan(1.05);
  });

  it('stands back, a little, for a Bell-Eater further down', () => {
    const s = frame(-12);
    expect(out.pull).toBeGreaterThan(1);
    expect(out.pull).toBeLessThanOrEqual(1.3);
    expect(s.bellFeet).toBeLessThan(B.bottom + 0.01);
    expect(s.heroHead).toBeGreaterThan(B.bannerBottom - 0.01);
  });

  it('never loses the warden, however far the Bell-Eater is', () => {
    for (const up of [-40, -20, 20, 40]) {
      const s = frame(up);
      expect(s.heroHead).toBeGreaterThan(B.bannerBottom - 0.01);
      expect(s.heroFeet).toBeLessThan(B.bottom);
      expect(out.pull).toBeLessThanOrEqual(1.3);
    }
  });

  it('keeps the body of a Bell-Eater up the screen under the boss plate', () => {
    expect(screenY(8, 4, D)).toBeLessThan(B.top);
    const s = frame(8);
    expect(s.bellBody).toBeGreaterThan(B.top - 0.01);
  });

  it('eases in at the edge of the bar instead of snapping', () => {
    const half = B.centre * 2 * D * Math.tan(NIGHT_FOV / 2) * (16 / 9);
    frame(-8, half + 2.5 - 0.5);
    const mid = out.up;
    frame(-8, 0);
    const full = out.up;
    expect(mid).toBeLessThan(0);
    expect(mid).toBeGreaterThan(full);
  });
});
