import { describe, expect, it } from 'vitest';
import { LUNGE } from '../rules/lunge';
import { HUD_BANDS } from '../ui/bands';
import {
  type BarFrame,
  clearOfBar,
  framePull,
  frameWarning,
  heroLift,
  LIFT_PULL_FADE,
  liftY,
  NIGHT_FOV,
  SIDE_REACH,
  sideReach,
  WARN_BODY,
  WARN_HERO,
  WARN_MAX_PULL,
  type WarnFrame,
} from './framing';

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

describe('frameWarning', () => {
  const PHONE = 390 / 844;
  const D = 27 * framePull(PHONE, BASE);
  const T = Math.tan(NIGHT_FOV / 2);
  const out: WarnFrame = { side: 0, pull: 1, fits: true };
  /** Across-screen NDC (-1 left, +1 right) of a ground point, camera framed by `out`. */
  const ndcX = (across: number, up: number, focusUp: number, aspect: number) => {
    const depth = (up - focusUp) * Math.cos(PITCH) + D * out.pull;
    return (across - out.side) / (depth * T * aspect);
  };
  /** True when every disc (and the warden) is whole on screen, side to side. */
  const allIn = (pts: number[], focusUp: number, aspect = PHONE) => {
    const list = [0, 0, WARN_HERO, ...pts];
    for (let i = 0; i < list.length; i += 3) {
      const [a, u, r] = [list[i] ?? 0, list[i + 1] ?? 0, list[i + 2] ?? 0];
      if (ndcX(a + r, u, focusUp, aspect) > 1.0001 || ndcX(a - r, u, focusUp, aspect) < -1.0001)
        return false;
    }
    return true;
  };
  /** A charge from the boss at (across, up) toward the warden, 14 m long, lane 1.6 m half-wide. */
  const charge = (a: number, u: number) => {
    const d = Math.hypot(a, u);
    return [a, u, WARN_BODY, a - (a / d) * 14, u - (u / d) * 14, 2.1];
  };

  it('leaves the camera alone when the warning is already in view', () => {
    const pts = [3, 6, WARN_BODY];
    frameWarning(out, pts, 1, 0, 0, D, PITCH, PHONE);
    expect(out.side).toBe(0);
    expect(out.pull).toBe(1);
    expect(out.fits).toBe(true);
  });

  it('brings a charge from off the side of a phone into view', () => {
    for (const [a, u, fu] of [
      [14, 2, 0],
      [-15, -3, 1],
      [12, 8, 2],
      [-11, 6, 0],
    ] as const) {
      const pts = charge(a, u);
      // Before: the Bell-Eater is off the side.
      out.side = 0;
      out.pull = 1;
      expect(allIn(pts, fu)).toBe(false);
      frameWarning(out, pts, 2, 0, fu, D, PITCH, PHONE);
      expect(out.fits).toBe(true);
      expect(out.pull).toBeLessThanOrEqual(WARN_MAX_PULL);
      expect(allIn(pts, fu)).toBe(true);
    }
  });

  it('keeps the toll ring and the warden in view', () => {
    const pts = [6, 4, 9.5];
    frameWarning(out, pts, 1, 0, 0, D, PITCH, PHONE);
    expect(out.fits).toBe(true);
    expect(allIn(pts, 0)).toBe(true);
  });

  it('moves no further than it must', () => {
    const pts = charge(14, 2);
    frameWarning(out, pts, 2, -1, 0, D, PITCH, PHONE);
    const first = out.side;
    // A focus already inside the range stays where it was.
    frameWarning(out, pts, 2, first, 0, D, PITCH, PHONE);
    expect(out.side).toBeCloseTo(first, 9);
  });

  it('never loses the warden when the warning is too wide, and says so', () => {
    for (const a of [-40, 40]) {
      const pts = charge(a, 0);
      frameWarning(out, pts, 2, 0, 0, D, PITCH, PHONE);
      expect(out.fits).toBe(false);
      expect(out.pull).toBe(WARN_MAX_PULL);
      expect(allIn([], 0)).toBe(true);
      // It leans toward the attack.
      expect(Math.sign(out.side)).toBe(Math.sign(a));
    }
  });
});

describe('the hero clear of the HUD on a wide screen', () => {
  it('lifts him to the middle of the play the HUD leaves', () => {
    const y = liftY(HUD_BANDS);
    expect(y).toBeLessThan(HUD_BANDS.centre + 0.25);
    expect(y).toBeLessThan(0.5);
    expect(y).toBeGreaterThan(HUD_BANDS.top);
    // The focus moves down the screen by that much ground, so his feet land at y.
    const down = heroLift(BASE, PITCH, HUD_BANDS, 1);
    expect(down).toBeGreaterThan(0);
    const g = ground(BASE);
    // Roughly: half the frame's ground times how far off centre he stands.
    expect(down).toBeGreaterThan((0.5 - y) * g.behind * 2 * 0.5);
    expect(down).toBeLessThan((0.5 - y) * g.ahead * 2 * 1.5);
  });

  it('keeps an upright phone centred (its frame is already pulled back)', () => {
    expect(heroLift(BASE, PITCH, HUD_BANDS, 2.3)).toBe(0);
    expect(heroLift(BASE, PITCH, HUD_BANDS, 1 + LIFT_PULL_FADE)).toBe(0);
    const half = heroLift(BASE, PITCH, HUD_BANDS, 1 + LIFT_PULL_FADE / 2);
    expect(half).toBeCloseTo(heroLift(BASE, PITCH, HUD_BANDS, 1) / 2, 5);
  });
});
