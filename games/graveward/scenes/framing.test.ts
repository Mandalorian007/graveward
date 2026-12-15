import { describe, expect, it } from 'vitest';
import { LUNGE } from '../rules/lunge';
import { framePull, NIGHT_FOV, SIDE_REACH, sideReach } from './framing';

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
